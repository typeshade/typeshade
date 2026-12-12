import bakeModule from './src/pt-bake.shade.ts';
import uploadModule from './src/pt-upload.shade.ts';
import { Pacer, pacerOptions } from './pacer.ts';
import { CACHE_VERSION, bytesOf, exposeBlobs, normalizeDir, sha256Hex, type FileEntry, type Manifest } from './cache.ts';
import { pyramidLayout } from './mapmath.ts';
import { refDefaults, surfaceBound, type Ctx } from './ptcommon.ts';
import { SKY_SIZE } from './cacheworld.ts';
import { CASCADE_COUNT, FOAM_N, N, TERRAIN_N } from './settings.ts';

const STILL = { azimuth: 0, elevation: 0.3, radius: 10, height: 1 };

export async function prepare(ctx: Ctx) {
  const { params, out, num } = ctx;
  const dir = normalizeDir(params.get('out') ?? '');
  if (dir === '') throw new Error('prepare needs out=<name>: the cache goes to scratch/ocean/cache/<name>');
  const options = { ...pacerOptions(num), maxSeconds: num('maxsec', 3600) };
  const phases: Record<string, Pacer> = {};
  const phase = (name: string, width = 1, height = 1) => (phases[name] ??= new Pacer(width, height, options));
  const pageStart = performance.now();
  const st: any = { sunElevation: num('sun', 0.5), sunAzimuth: num('saz', 2.9), exposure: num('exp', 4), chlorophyll: num('chl', 0.2), debug: 0 };
  const T = num('t', 10), DT = num('dt', 0.25), wetT = num('wetT', 12), open = num('open', 0);
  const mapN = num('mapn', 2048), texel = num('texel', 0.25), levels = num('levels', 6);
  const centre: [number, number] = [num('mapx', 0), num('mapz', 0)];
  const layout = pyramidLayout(mapN, levels);

  const terrainPacer = phase('terrain');
  const { device, sim, scene, terrain } = await ctx.setup(false, 64, 64, undefined, { submit: (fr) => terrainPacer.submitTimed(fr), batch: num('tbatch', 3) });
  const maxBinding = (device.limits?.maxStorageBufferBindingSize as number | undefined) ?? 0;
  const mapBytes = mapN * mapN * 16;
  if (maxBinding > 0 && mapBytes > maxBinding) throw new Error(`mapn=${mapN} needs a ${mapBytes} byte storage buffer; this device binds at most ${maxBinding} (maxStorageBufferBindingSize)`);

  const ocean = ctx.settingsFromQuery();
  const terrainSettings = ctx.terrainFromQuery!();
  await phase('sim').timedCall(() => sim.bake(ocean));
  let time = 0;
  while (time < T) {
    time += DT;
    const t = time;
    await sim.step(ocean, t, DT);
    await scene.surfStep(ocean, t, DT, { disp: sim.disp, slope: sim.slope });
  }
  await scene.wetInit(ocean);
  for (let t = Math.max(0, time - wetT); t < time; t += DT) await scene.wetStep(ocean, t + DT, DT);
  await scene.lightFor(st);
  const light = await scene.lightFor(st);

  const V = scene.view(STILL, st, ocean, time, 0);
  const R0 = { ...refDefaults(mapN, mapN, V), open, flat: 0, useMap: 0, bound: surfaceBound(V, open === 1) };
  const Q = { origin: [centre[0] - (mapN * texel) / 2, centre[1] - (mapN * texel) / 2] as [number, number], texel, size: mapN, levels };
  const bake = device.load(bakeModule);
  const [mapBake, pyramidLevel, mapProbe] = await Promise.all(['mapBake', 'pyramidLevel', 'mapProbe'].map((n) => bake.compute(n)));
  const mapOut = device.array(mapN * mapN * 4, 'f32');
  const pyrOut = device.array(layout.width * layout.height * 2, 'f32');
  const cascadeBindings = { V, disp: sim.disp, slope: sim.slope, smp: scene.smp, terrainTex: terrain.texture, clampSmp: scene.clampSmp };

  await phase('mapbake', mapN, mapN).pass((tile) => {
    const fr = device.frame();
    fr.dispatch(mapBake, { ...cascadeBindings, R: { ...R0, tile: [tile.x, tile.y] }, Q, mapOut } as never, [tile.groupsX, tile.groupsY, 1]);
    return fr;
  });
  for (let level = 1; level <= levels; level++) {
    const cells = mapN >> level;
    await phase(`pyramid${level}`, cells, cells).pass((tile) => {
      const fr = device.frame();
      fr.dispatch(pyramidLevel, { R: { ...R0, tile: [tile.x, tile.y] }, Q, B: { level }, mapOut, pyrOut } as never, [tile.groupsX, tile.groupsY, 1]);
      return fr;
    });
  }

  const probeFrames = num('probeframes', 8), probeSpp = num('probespp', 16), probeGroups = 64;
  const probeBuf = device.array(probeGroups * 64 * 4, 'f32');
  const probe = { samples: 0, maxHeight: 0, meanHeight: 0, maxNormal: 0, meanNormal: 0, texel, note: 'sampled at random points of the map interior: |height(cascades) - height(map)| in m, |normal(cascades) - normal(map)| as a vector length' };
  let sumHeight = 0, sumNormal = 0;
  for (let f = 0; f < probeFrames; f++) {
    await phase('probe').submitTimed((() => {
      const fr = device.frame();
      fr.dispatch(mapProbe, { ...cascadeBindings, R: { ...R0, spp: probeSpp, frame: f, seed: 11 }, Q, mapOut, probeOut: probeBuf } as never, [probeGroups, 1, 1]);
      return fr;
    })());
    const p = Float32Array.from(await probeBuf.read());
    for (let i = 0; i < probeGroups * 64; i++) {
      probe.maxHeight = Math.max(probe.maxHeight, p[i * 4]!);
      sumHeight += p[i * 4 + 1]!;
      probe.maxNormal = Math.max(probe.maxNormal, p[i * 4 + 2]!);
      sumNormal += p[i * 4 + 3]!;
    }
    probe.samples += probeGroups * 64 * probeSpp;
  }
  probe.meanHeight = sumHeight / probe.samples;
  probe.meanNormal = sumNormal / probe.samples;
  console.log(`map probe vs cascades: ${JSON.stringify(probe)}`);

  const exportProgram = device.load(uploadModule);
  const exportLayer = await exportProgram.compute('exportLayer');
  const exportLayers = async (texture: unknown) => {
    const buf = device.array(N * N * CASCADE_COUNT * 4, 'f32');
    for (let layer = 0; layer < CASCADE_COUNT; layer++) {
      await phase(`export-layer`, N, N).pass((tile) => {
        const fr = device.frame();
        fr.dispatch(exportLayer, { U: { x: tile.x, y: tile.y, width: N, height: N, layer, base: 0 }, layers: texture, exported: buf } as never, [tile.groupsX, tile.groupsY, 1]);
        return fr;
      });
    }
    return Float32Array.from(await buf.read());
  };
  const readTexture = async (texture: { readFloats(): Promise<Float32Array> }) => {
    let data = new Float32Array(0);
    await phase('read').timedCall(async () => { data = await texture.readFloats(); });
    return data;
  };

  const data: Record<string, [Float32Array, number[], string]> = {
    'terrain.f32': [await readTexture(terrain.texture), [TERRAIN_N, TERRAIN_N, 4], 'rgba f32: height, sand, signed shore distance, unused'],
    'disp.f32': [await exportLayers(sim.disp), [CASCADE_COUNT, N, N, 4], 'layer, row, column, rgba f32 as water.shade.ts reads disp'],
    'slope.f32': [await exportLayers(sim.slope), [CASCADE_COUNT, N, N, 4], 'layer, row, column, rgba f32 as water.shade.ts reads slope'],
    'foam.f32': [await readTexture(sim.foamTexture), [FOAM_N, FOAM_N, 4], 'rgba f32: active, residual, jacobian, breaking'],
    'wet.f32': [await readTexture(scene.wetTexture()), [TERRAIN_N, TERRAIN_N, 4], 'rgba f32: damp, film, level, unused'],
    'surf.f32': [await readTexture(scene.surfTexture()), [TERRAIN_N, TERRAIN_N, 4], 'rgba f32: active, residual, breaking, unused'],
    'sky.f32': [await readTexture({ readFloats: () => scene.readSky() }), [SKY_SIZE[1], SKY_SIZE[0], 4], 'rgba f32 sky radiance, as skyTex'],
    'map.f32': [Float32Array.from(await mapOut.read()), [mapN, mapN, 4], 'rgba f32: height m, slope x, slope z, unused; Eulerian, the inverse map already applied'],
    'pyramid.f32': [Float32Array.from(await pyrOut.read()), [layout.height, layout.width, 2], `rg f32 min,max of the height; atlas of levels 1..${levels}, level k at column ${mapN} - ${mapN}/2^(k-1), cell = 2^k texels with a one-texel border`],
  };

  const blobs: Record<string, Uint8Array> = {};
  const files: Record<string, FileEntry> = {};
  for (const [name, [f32, dims, layoutText]] of Object.entries(data)) {
    const bytes = bytesOf(f32);
    blobs[name] = bytes;
    files[name] = { bytes: bytes.byteLength, sha256: await sha256Hex(bytes), dims, layout: layoutText };
  }
  const ai = (device.native as any).adapterInfo;
  Object.assign(phases, { sim: { stats: () => sim.stepStats() }, 'wet+surf tiles': { stats: () => scene.tileStats().terrainTiles }, sky: { stats: () => scene.tileStats().sky } });
  const stats = Object.fromEntries(Object.entries(phases).map(([k, p]) => [k, p.stats()]));
  const manifest: Manifest = {
    version: CACHE_VERSION,
    commit: params.get('commit') ?? 'unknown',
    createdAt: new Date().toISOString(),
    adapter: ai ? `${ai.vendor} / ${ai.architecture} / ${ai.description}` : 'n/a',
    userAgent: navigator.userAgent,
    endianness: 'little',
    params: Object.fromEntries(params.entries()),
    ocean: { ...ocean },
    terrain: { ...terrainSettings },
    scene: { time, t: T, dt: DT, wetT, sunElevation: st.sunElevation, sunAzimuth: st.sunAzimuth, chlorophyll: st.chlorophyll, exposure: st.exposure, open },
    sizes: { terrainN: TERRAIN_N, cascadeN: N, cascades: CASCADE_COUNT, foamN: FOAM_N, sky: SKY_SIZE },
    map: { size: mapN, texel, origin: Q.origin, levels, atlas: [layout.width, layout.height], centre },
    light: { key: light.key, sun: light.sun, sky: light.sky, transmittance: light.transmittance },
    probe,
    timings: { pageSeconds: (performance.now() - pageStart) / 1000, terrain: terrain.timings, phases: stats },
    files,
  };
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest, null, 1));
  blobs['manifest.json'] = manifestBytes;
  exposeBlobs(blobs);
  out.blobs = Object.fromEntries(Object.entries(blobs).map(([k, v]) => [k, v.byteLength]));
  out.cacheDir = dir;
  const lines = Object.entries(phases).map(([name, p]) => {
    const s = p.stats();
    return `phase ${name}: ${s.submissions} submissions, mean ${s.meanMs.toFixed(2)} ms, max ${s.maxMs.toFixed(2)} ms, over budget ${s.overBudget}, busy ${s.busyMs.toFixed(0)} ms, wall ${s.wallMs.toFixed(0)} ms, tile ${s.finalTile.join('x')}`;
  });
  for (const line of lines) console.log(line);
  out.report = [`prepare ${dir}: t=${time}, map ${mapN}x${mapN} at ${texel} m, ${levels} levels, page ${((performance.now() - pageStart) / 1000).toFixed(1)} s, ${Object.keys(blobs).length} files`, ...lines];
  out.done = true;
}
