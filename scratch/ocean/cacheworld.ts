import uploadModule from './src/pt-upload.shade.ts';
import { Pacer, pacerOptions } from './pacer.ts';
import { BASE_FILES, MAP_FILES, fetchManifest, fetchVerified, mismatches, normalizeDir, type Manifest } from './cache.ts';
import { CASCADE_COUNT, FOAM_N, N, TERRAIN_N } from './settings.ts';
import type { Ctx } from './ptcommon.ts';

export const SKY_SIZE: [number, number] = [256, 128];
export const MAP_NAMES = ['Q', 'mapTex', 'pyrTex'];

export interface MapBindings {
  Q: { origin: [number, number]; texel: number; size: number; levels: number };
  mapTex: unknown;
  pyrTex: unknown;
}

export function dummyMap(device: any): MapBindings {
  return {
    Q: { origin: [0, 0], texel: 1, size: 0, levels: 0 },
    mapTex: device.texture({ size: [1, 1], format: 'rgba32float' }),
    pyrTex: device.texture({ size: [1, 1], format: 'rg32float' }),
  };
}

export async function makeUploader(device: any, num: (k: string, d: number) => number) {
  const program = device.load(uploadModule);
  const [copyHalf, copyFull, copyPair, copyLayer] = await Promise.all(['copyHalf', 'copyFull', 'copyPair', 'copyLayer'].map((n) => program.compute(n)));
  const options = { ...pacerOptions(num), maxSeconds: num('maxsec', 3600), budgetMs: Math.min(num('budgetms', 10), num('upbudgetms', 6)), tile: Math.min(num('tile', 64), 32) };
  const pacers: Record<string, Pacer> = {};
  const warmed = new Set<unknown>();
  const warmMs: number[] = [];
  const warm = async (target: unknown, entry: any, bindings: Record<string, unknown>) => {
    if (warmed.has(target)) return;
    warmed.add(target);
    const fr = device.frame();
    fr.dispatch(entry, bindings as never, [1, 1, 1]);
    const t0 = performance.now();
    await fr.submit();
    warmMs.push(+(performance.now() - t0).toFixed(1));
    await new Promise<void>((r) => setTimeout(r, 50));
  };
  const run = async (label: string, entry: any, extra: Record<string, unknown>, data: Float32Array, width: number, height: number, layer: number) => {
    const buf = device.array(data);
    await warm(Object.values(extra)[0], entry, { U: { x: 0, y: 0, width, height, layer }, ...extra, texels: buf });
    const pacer = (pacers[label] ??= new Pacer(width, height, options));
    await pacer.pass((tile) => {
      const fr = device.frame();
      fr.dispatch(entry, { U: { x: tile.x, y: tile.y, width, height, layer }, ...extra, texels: buf } as never, [tile.groupsX, tile.groupsY, 1]);
      return fr;
    });
    device.release(buf);
  };
  return {
    pacers,
    warmMs,
    half: (label: string, texture: unknown, data: Float32Array, width: number, height: number) => run(label, copyHalf, { toHalf: texture }, data, width, height, 0),
    full: (label: string, texture: unknown, data: Float32Array, width: number, height: number) => run(label, copyFull, { toFull: texture }, data, width, height, 0),
    pair: async (label: string, texture: unknown, data: Float32Array, width: number, height: number) => {
      const buf = device.array(data);
      await warm(texture, copyPair, { U: { x: 0, y: 0, width, height, layer: 0 }, pairs: buf, toPair: texture });
      const pacer = (pacers[label] ??= new Pacer(width, height, options));
      await pacer.pass((tile) => {
        const fr = device.frame();
        fr.dispatch(copyPair, { U: { x: tile.x, y: tile.y, width, height, layer: 0 }, pairs: buf, toPair: texture } as never, [tile.groupsX, tile.groupsY, 1]);
        return fr;
      });
      device.release(buf);
    },
    layers: async (label: string, texture: unknown, data: Float32Array, width: number, height: number, count: number) => {
      const buf = device.array(data);
      await warm(texture, copyLayer, { U: { x: 0, y: 0, width, height, layer: 0 }, texels: buf, toLayers: texture });
      for (let layer = 0; layer < count; layer++) {
        const pacer = (pacers[`${label}${layer}`] ??= new Pacer(width, height, options));
        await pacer.pass((tile) => {
          const fr = device.frame();
          fr.dispatch(copyLayer, { U: { x: tile.x, y: tile.y, width, height, layer }, texels: buf, toLayers: texture } as never, [tile.groupsX, tile.groupsY, 1]);
          return fr;
        });
      }
      device.release(buf);
    },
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
  const get = (name: string) => fetchVerified(dir, name, manifest.files[name]!);
  await up.half('terrain', terrain.texture, await get('terrain.f32'), TERRAIN_N, TERRAIN_N);
  await up.layers('disp', sim.disp, await get('disp.f32'), N, N, CASCADE_COUNT);
  await up.layers('slope', sim.slope, await get('slope.f32'), N, N, CASCADE_COUNT);
  await up.half('foam', sim.foamTexture, await get('foam.f32'), FOAM_N, FOAM_N);
  await up.half('wet', scene.wetTexture(), await get('wet.f32'), TERRAIN_N, TERRAIN_N);
  await up.half('surf', scene.surfTexture(), await get('surf.f32'), TERRAIN_N, TERRAIN_N);
  await up.half('sky', scene.skyTex, await get('sky.f32'), SKY_SIZE[0], SKY_SIZE[1]);
  let map = dummyMap(device);
  if (opts.map) {
    const m = manifest.map!;
    const mapTex = device.texture({ size: [m.size, m.size], format: 'rgba32float', storage: true });
    const pyrTex = device.texture({ size: m.atlas, format: 'rg32float', storage: true });
    await up.full('map', mapTex, await get('map.f32'), m.size, m.size);
    await up.pair('pyramid', pyrTex, await get('pyramid.f32'), m.atlas[0], m.atlas[1]);
    map = { Q: { origin: m.origin, texel: m.texel, size: m.size, levels: m.levels }, mapTex, pyrTex };
  }
  scene.restoreLight(st, manifest.light);
  const stats = Object.fromEntries(Object.entries(up.pacers).map(([k, p]) => [k, p.stats()]));
  console.log(`cache ${dir}: loaded ${[...BASE_FILES, ...(opts.map ? MAP_FILES : [])].length} files, commit ${manifest.commit}, t=${manifest.scene.time}, adapter ${manifest.adapter}; upload ${JSON.stringify(stats)}; upload warm-up ms ${JSON.stringify(up.warmMs)}`);
  return { device, sim, scene, terrain, ocean: manifest.ocean, time: manifest.scene.time, map, manifest };
}
