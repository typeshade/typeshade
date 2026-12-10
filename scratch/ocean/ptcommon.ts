import { array } from 'typeshade/runtime';
import pathModule from './src/pathtrace.shade.ts';
import fluxModule from './src/pt-flux.shade.ts';
import { atmosphereFor, opticsFor } from './physics.ts';
import { TERRAIN } from './settings.ts';
import { Pacer, pacerOptions } from './pacer.ts';
import { MAP_NAMES, dummyMap, loadCachedState } from './cacheworld.ts';
import { WaveRunner } from './wave.ts';

export interface Ctx {
  params: URLSearchParams;
  out: Record<string, unknown>;
  num: (k: string, d: number) => number;
  setup: (withCanvas: boolean, W: number, H: number, format?: string, opts?: { skipTerrain?: boolean; submit?: (frame: { submit(): Promise<unknown> }) => Promise<unknown>; batch?: number }) => Promise<any>;
  terrainFromQuery?: () => any;
  warmUp: (sim: any, s: any, T: number, DT: number, after?: (t: number) => Promise<unknown>) => Promise<number>;
  findBeach: (terrain: any, windAngle: number) => Promise<any>;
  settingsFromQuery: () => any;
}

export const SUN_RADIUS = 0.004675;

export interface World {
  device: any;
  scene: any;
  sim: any;
  terrain: any;
  ocean: any;
  time: number;
  st: any;
  view: (cam: any) => any;
  O: any;
  A: any;
  shared: Record<string, unknown>;
  path: any;
  flux: any;
  entries: Record<string, any>;
  V: any;
}

export async function buildWorld(ctx: Ctx, W: number, H: number, st: { sunElevation: number; sunAzimuth: number; exposure: number; chlorophyll: number }, cam: any, over?: { beach?: boolean }): Promise<World> {
  let device: any, sim: any, scene: any, terrain: any, ocean: any, time: number, map: any;
  if (ctx.params.has('cache')) {
    ({ device, sim, scene, terrain, ocean, time, map } = await loadCachedState(ctx, W, H, undefined, st, { map: ctx.num('usemap', 0) === 1, open: ctx.params.get('open') === '1' ? 1 : 0 }));
  } else {
    ({ device, sim, scene, terrain } = await ctx.setup(false, W, H));
    ocean = ctx.settingsFromQuery();
    time = await ctx.warmUp(sim, ocean, ctx.num('t', 10), ctx.num('dt', 0.25));
    map = dummyMap(device);
  }
  await scene.lightFor(st);
  const V = scene.view(cam, st, ocean, time, 0);
  const A = atmosphereFor(scene.sunOf(st));
  const O = opticsFor(st.chlorophyll, ocean);
  const shared = { V, A, O, skyTex: scene.skyTex, skySmp: scene.skySmp, terrainTex: terrain.texture, clampSmp: scene.clampSmp, smp: scene.smp, M: scene.M, disp: sim.disp, slope: sim.slope, ...map };
  const path = device.load(pathModule);
  const flux = device.load(fluxModule);
  const entries: Record<string, any> = {};
  for (const n of ['advancePixels', 'advanceProbe', 'tally', 'inverseProbe']) entries[n] = await path.compute(n);
  for (const n of ['fluxProbe', 'energyProbe']) entries[n] = await flux.compute(n);
  return { device, scene, sim, terrain, ocean, time, st, view: (c) => scene.view(c, st, ocean, time, 0), O, A, shared, path, flux, entries, V };
}

export function surfaceBound(V: any, open: boolean): number {
  const amp = open ? 1 : Math.max(...(V.shoal as number[]));
  return 1.3 * V.hs * amp + Math.abs(V.setup) + 0.5 * V.swash + 0.5;
}

export function refDefaults(W: number, H: number, V: any) {
  return {
    seed: 1, frame: 0, spp: 4, maxOrders: 48, flat: 0, open: 0, bed: 1, wet: 1, rule: 0, sunScale: 1, skyScale: 1, aerialOn: 1,
    coneAngle: 0.25, coneMix: 0.5, bound: surfaceBound(V, false), bedScale: 1, size: [W, H], photons: 0, bedDepth: 0,
    bedColor: [0, 0, 0], useMap: 0, phaseMode: 1, probeRay: 0, target: 0, slots: 0, budget: 0, sunWiden: 1, only: 0, rough: 0, sunWidenR: 1, tilt: 0, origin: [0, 0, 0], line: 0, direction: [0, 0, 1], extra: 0, tile: [0, 0],
  } as Record<string, any>;
}

export function sunCone(sunY: number, index: number) {
  const sinI = Math.sqrt(1 - sunY * sunY), sinT = sinI / index, cosT = Math.sqrt(1 - sinT * sinT);
  return 1.3 * (SUN_RADIUS / index) * Math.max(1, sunY / cosT);
}

export const fresnelExact = (cosI: number, n: number) => {
  const sinT = Math.sqrt(Math.max(1 - cosI * cosI, 0)) / n, cosT = Math.sqrt(1 - sinT * sinT);
  const rs = (cosI - n * cosT) / (cosI + n * cosT), rp = (n * cosI - cosT) / (n * cosI + cosT);
  return 0.5 * (rs * rs + rp * rp);
};

export async function runProbe(w: World, entry: string, bindings: Record<string, unknown>, groups: number, frames: number, perThread: number, slotsPerThread: number, threads = 64) {
  const buf = array(groups * threads * slotsPerThread * 4, 'f32');
  const options = pacerOptions((k, d) => Number(new URLSearchParams(location.search).get(k) ?? d));
  const drop0 = entry === 'rayProbe' ? [] : entry === 'inverseProbe' ? ['A', 'O', 'skyTex', 'skySmp', 'M', ...MAP_NAMES] : ['A', 'skyTex', 'skySmp', 'M'];
  const bound0 = Object.fromEntries(Object.entries(bindings).filter(([k]) => !drop0.includes(k)));
  const warm = w.device.frame();
  warm.dispatch(w.entries[entry], { ...bound0, R: { ...(bindings.R as object), frame: 0, spp: 0, photons: 0 }, probeOut: array(groups * threads * slotsPerThread * 4, 'f32') } as never, [1, 1, 1]);
  const w0 = performance.now();
  await warm.submit();
  const warmMs = performance.now() - w0;
  await new Promise<void>((r) => setTimeout(r, 50));
  const pacer = new Pacer(1, 1, options);
  const accumulates = entry !== 'inverseProbe';
  let chunk = accumulates ? Math.min(perThread, 1) : perThread;
  let counter = 0;
  for (let f = 0; f < frames; f++) {
    for (let left = perThread; left > 0; ) {
      const take = Math.min(chunk, left);
      const R = { ...(bindings.R as object), frame: counter++, spp: take, photons: take };
      const fr = w.device.frame();
      const drop = entry === 'rayProbe' ? [] : entry === 'inverseProbe' ? ['A', 'O', 'skyTex', 'skySmp', 'M', ...MAP_NAMES] : ['A', 'skyTex', 'skySmp', 'M'];
      const bound = Object.fromEntries(Object.entries(bindings).filter(([k]) => !drop.includes(k)));
      fr.dispatch(w.entries[entry], { ...bound, R, probeOut: buf } as never, [groups, 1, 1]);
      const ms = await pacer.submitTimed(fr);
      left -= take;
      if (accumulates) chunk = ms > 5.5 ? Math.max(1, Math.floor(chunk / 2)) : ms < 2.8 ? Math.min(perThread, chunk * 2) : chunk;
      if (!accumulates) break;
    }
  }
  console.log(`probe ${entry}: warm-up ${warmMs.toFixed(1)} ms (outside the run), ${JSON.stringify(pacer.stats())}`);
  return Float32Array.from(await buf.read());
}

export async function runWaveProbe(w: World, bindings: Record<string, unknown>, groups: number, perThread: number) {
  const slots = groups * 64;
  const runner = new WaveRunner(w.device, { advance: w.entries.advanceProbe, tally: w.entries.tally }, slots, pacerOptions((k, d) => Number(new URLSearchParams(location.search).get(k) ?? d)));
  const buf = array(slots * 11 * 4, 'f32');
  const stats = await runner.run(bindings, { ...(bindings.R as object), probeRay: 1 }, { probeOut: buf }, perThread, Number(new URLSearchParams(location.search).get('maxsec') ?? 600), 8);
  console.log(`wave probe: ${JSON.stringify({ ...stats, firstMs: undefined })}`);
  if (stats.aborted || !stats.complete) throw new Error(`wave probe did not complete: ${stats.abortMessage || `min samples ${stats.samplesMin} of ${perThread}`}`);
  return Float32Array.from(await buf.read());
}

export function reduceRadiance(data: Float32Array, n: number) {
  let count = 0;
  const sum = [0, 0, 0], sq = [0, 0, 0], lost = [0, 0], orders = Array.from({ length: 8 }, () => [0, 0, 0]);
  for (let t = 0; t < n; t++) {
    const b = t * 11 * 4;
    count += data[b + 3]!;
    for (let c = 0; c < 3; c++) {
      sum[c]! += data[b + c]!;
      sq[c]! += data[b + 4 + c]!;
      for (let k = 0; k < 8; k++) orders[k]![c]! += data[b + (2 + k) * 4 + c]!;
    }
    const l = data[b + 7]!;
    lost[0]! += l % 1000;
    lost[1]! += Math.floor(l / 1000);
  }
  const mean = sum.map((s) => s / count);
  const sem = sq.map((q, c) => Math.sqrt(Math.max(q / count - mean[c]! ** 2, 0) / count));
  return { count, mean, sem, orders: orders.map((o) => o.map((v) => v / count)), lost: lost[0]! / count, stuck: lost[1]! / count };
}

export function tonemap(rgb: number[], exposure: number, white: number[]) {
  return rgb.map((v, c) => {
    const x = (v / white[c]!) * exposure;
    const t = Math.min(Math.max((x * (x * 2.51 + 0.03)) / (x * (x * 2.43 + 0.59) + 0.14), 0), 1);
    return t <= 0.0031308 ? t * 12.92 : 1.055 * t ** (1 / 2.4) - 0.055;
  });
}

export const terrainTile = TERRAIN;
export const hex = async (bytes: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).map((b) => b.toString(16).padStart(2, '0')).join('');
export function b64(f32: Float32Array): string {
  const u = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
