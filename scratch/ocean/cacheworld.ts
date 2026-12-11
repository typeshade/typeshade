import uploadModule from './src/pt-upload.shade.ts';
import { Pacer, pacerOptions } from './pacer.ts';
import { census, hardStop, setPhase } from './census.ts';
import { BASE_FILES, MAP_FILES, fetchManifest, fetchVerified, mismatches, normalizeDir, type Manifest } from './cache.ts';
import { CASCADE_COUNT, FOAM_N, N, TERRAIN_N } from './settings.ts';
import type { Ctx } from './ptcommon.ts';

export const SKY_SIZE: [number, number] = [256, 128];
export const MAP_NAMES = ['Q', 'mapTex', 'pyrTex'];
export const MAP_LAYERS = 8;

export interface MapBindings {
  Q: { origin: [number, number]; texel: number; size: number; levels: number };
  mapTex: unknown;
  pyrTex: unknown;
}

export function dummyMap(device: any): MapBindings {
  return {
    Q: { origin: [0, 0], texel: 1, size: 0, levels: 0 },
    mapTex: device.texture({ size: [1, 1, 2], format: 'rgba32float' }),
    pyrTex: device.texture({ size: [1, 1], format: 'rg32float' }),
  };
}

// One band is one buffer write, which rides the next submission whole and which no pacer can
// split (REPORT.md section 27).
const BAND_BYTES = 1024 * 1024;

export async function makeUploader(device: any, num: (k: string, d: number) => number) {
  const program = device.load(uploadModule);
  const [copyHalf, copyFullLayer, copyPair, copyLayer] = await Promise.all(['copyHalf', 'copyFullLayer', 'copyPair', 'copyLayer'].map((n) => program.compute(n)));
  const options = { ...pacerOptions(num), maxSeconds: num('maxsec', 3600), budgetMs: Math.min(num('budgetms', 10), num('upbudgetms', 6)), tile: Math.min(num('tile', 64), 32) };
  const pacers: Record<string, Pacer> = {};
  const warmed = new Set<unknown>();
  const warmMs: { label: string; step: string; ms: number }[] = [];
  const timed = async (label: string, step: string, submit: () => unknown) => {
    const before = setPhase(`up:${label}:${step.replace(/\d+$/, '')}`);
    const t0 = performance.now();
    await submit();
    warmMs.push({ label, step, ms: +(performance.now() - t0).toFixed(1) });
    setPhase(before);
    await new Promise<void>((r) => setTimeout(r, 50));
  };
  const clear = async (label: string, texture: any, layers: number) => {
    const gpu = device.native;
    await timed(label, 'flush', () => { gpu.queue.submit([]); return gpu.queue.onSubmittedWorkDone(); });
    for (let layer = 0; layer < layers; layer++) {
      await timed(label, `clear${layer}`, () => {
        const encoder = gpu.createCommandEncoder();
        const view = texture.texture.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: 0, mipLevelCount: 1 });
        encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }).end();
        gpu.queue.submit([encoder.finish()]);
        return gpu.queue.onSubmittedWorkDone();
      });
    }
  };
  const run = async (label: string, entry: any, target: string, texture: any, source: string, data: Float32Array, width: number, height: number, floats: number, layers: number) => {
    if (!warmed.has(texture)) {
      warmed.add(texture);
      await clear(label, texture, layers);
    }
    let rows = 1;
    while (rows * 2 <= height && rows * 2 * width * floats * 4 <= BAND_BYTES) rows *= 2;
    if (height % rows !== 0) throw new Error(`upload ${label}: height ${height} is not a multiple of the band ${rows}`);
    for (let layer = 0; layer < layers; layer++) {
      for (let base = 0; base < height; base += rows) {
        const from = (layer * height + base) * width * floats;
        const buf = device.array(data.subarray(from, from + rows * width * floats));
        const bindings = (x: number, y: number) => ({ U: { x, y, width, height: rows, layer, base }, [source]: buf, [target]: texture });
        const first = device.frame();
        first.dispatch(entry, bindings(0, 0) as never, [1, 1, 1]);
        await timed(label, 'flush data', () => { device.native.queue.submit([]); return device.native.queue.onSubmittedWorkDone(); });
        await timed(label, 'first dispatch', () => first.submit());
        setPhase(`up:${label}:tile`);
        const pacer = (pacers[label] ??= new Pacer(width, rows, options));
        await pacer.pass((tile) => {
          const fr = device.frame();
          fr.dispatch(entry, bindings(tile.x, tile.y) as never, [tile.groupsX, tile.groupsY, 1]);
          return fr;
        });
        setPhase('upload');
        device.release(buf);
      }
    }
  };
  return {
    pacers,
    warmMs,
    half: (label: string, texture: unknown, data: Float32Array, width: number, height: number) => run(label, copyHalf, 'toHalf', texture, 'texels', data, width, height, 4, 1),
    fullLayers: (label: string, texture: unknown, data: Float32Array, width: number, height: number, count: number) => run(label, copyFullLayer, 'toFullLayers', texture, 'texels', data, width, height, 4, count),
    pair: (label: string, texture: unknown, data: Float32Array, width: number, height: number) => run(label, copyPair, 'toPair', texture, 'pairs', data, width, height, 2, 1),
    layers: (label: string, texture: unknown, data: Float32Array, width: number, height: number, count: number) => run(label, copyLayer, 'toLayers', texture, 'texels', data, width, height, 4, count),
  };
}

export interface CachedState {
  device: any;
  sim: any;
  scene: any;
  terrain: any;
  ocean: any;
  time: number;
  map: MapBindings;
  manifest: Manifest;
  /** Mean of the residual foam of the cached open sea. */
  meanResidual: number;
}

export async function loadCachedState(ctx: Ctx, W: number, H: number, format: string | undefined, st: { sunElevation: number; sunAzimuth: number }, opts: { map: boolean; open: number }): Promise<CachedState> {
  const { params, num } = ctx;
  const dir = normalizeDir(params.get('cache') ?? '');
  const manifest = await fetchManifest(dir);
  const bad = mismatches(manifest, { terrainN: TERRAIN_N, cascadeN: N, cascades: CASCADE_COUNT, foamN: FOAM_N, sky: SKY_SIZE, map: opts.map, open: opts.open, sunElevation: st.sunElevation, sunAzimuth: st.sunAzimuth }, params);
  if (bad.length > 0) {
    for (const line of bad) console.log(`cache mismatch: ${line}`);
    throw new Error(`cache ${dir} refused: ${bad.length} mismatch(es): ${bad.join(' | ')}`);
  }
  const { device, sim, scene, terrain } = await (ctx as any).setup(false, W, H, format, { skipTerrain: true });
  const up = await makeUploader(device, num);
  setPhase('upload');
  const get = (name: string) => fetchVerified(dir, name, manifest.files[name]!);
  await up.half('terrain', terrain.texture, await get('terrain.f32'), TERRAIN_N, TERRAIN_N);
  await up.layers('disp', sim.disp, await get('disp.f32'), N, N, CASCADE_COUNT);
  await up.layers('slope', sim.slope, await get('slope.f32'), N, N, CASCADE_COUNT);
  const foam = await get('foam.f32');
  let residual = 0;
  for (let i = 1; i < foam.length; i += 4) residual += foam[i]!;
  const meanResidual = residual / (foam.length / 4);
  await up.half('foam', sim.foamTexture, foam, FOAM_N, FOAM_N);
  await up.half('wet', scene.wetTexture(), await get('wet.f32'), TERRAIN_N, TERRAIN_N);
  await up.half('surf', scene.surfTexture(), await get('surf.f32'), TERRAIN_N, TERRAIN_N);
  await up.half('sky', scene.skyTex, await get('sky.f32'), SKY_SIZE[0], SKY_SIZE[1]);
  let map = dummyMap(device);
  if (opts.map) {
    const m = manifest.map!;
    const mapTex = device.texture({ size: [m.size, m.size / MAP_LAYERS, MAP_LAYERS], format: 'rgba32float', storage: true });
    const pyrTex = device.texture({ size: m.atlas, format: 'rg32float', storage: true });
    await up.fullLayers('map', mapTex, await get('map.f32'), m.size, m.size / MAP_LAYERS, MAP_LAYERS);
    await up.pair('pyramid', pyrTex, await get('pyramid.f32'), m.atlas[0], m.atlas[1]);
    map = { Q: { origin: m.origin, texel: m.texel, size: m.size, levels: m.levels }, mapTex, pyrTex };
  }
  scene.restoreLight(st, manifest.light);
  const stats = Object.fromEntries(Object.entries(up.pacers).map(([k, p]) => [k, p.stats()]));
  console.log(`cache ${dir}: loaded ${[...BASE_FILES, ...(opts.map ? MAP_FILES : [])].length} files, commit ${manifest.commit}, t=${manifest.scene.time}, adapter ${manifest.adapter}; upload ${JSON.stringify(stats)}; upload warm-up ms ${JSON.stringify(up.warmMs)}`);
  console.log(`census after upload: ${JSON.stringify(await census())}`);
  await hardStop('upload');
  setPhase('setup');
  return { device, sim, scene, terrain, ocean: manifest.ocean, time: manifest.scene.time, map, manifest, meanResidual };
}
