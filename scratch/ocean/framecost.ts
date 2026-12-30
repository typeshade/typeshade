import { createScene, type CameraState, type FrameParts, type SceneState } from './scene.ts';
import sceneCut from './src/scene-cut.shade.ts';
import waterCut from './src/water-cut.shade.ts';
import { atmosphereFor, cascadesFor, opticsFor, shoalTables } from './physics.ts';
import { paramsFor, shoreFor } from './settings.ts';
import { invert, lookAt, mul, perspective } from './mat.ts';

interface Variant {
  name: string;
  group: string;
  parts?: FrameParts;
  mask?: number;
  waterOff?: number;
  original?: boolean;
}

const NO_DRAWS: FrameParts = { sky: false, terrain: false, blit: false, water: false };
const NO_WATER: FrameParts = { water: false };
const TERRAIN_ONLY_BLIT: FrameParts = { water: false };

export const VARIANTS: Variant[] = [
  { name: 'full-orig', group: 'A', original: true },
  { name: 'full', group: 'A' },
  { name: 'empty-passes', group: 'A', parts: NO_DRAWS },
  { name: 'sky', group: 'A', parts: { terrain: false, blit: false, water: false } },
  { name: 'sky+terrain', group: 'A', parts: { blit: false, water: false } },
  { name: 'sky+terrain+blit (no water)', group: 'A', parts: NO_WATER },
  { name: 'water-only (blit+water over cleared scene)', group: 'A', parts: { sky: false, terrain: false } },
  { name: 'no-sky', group: 'A', parts: { sky: false } },
  { name: 'no-terrain', group: 'A', parts: { terrain: false } },
  { name: 'no-water (waterOff=1: fragment returns early, mesh drawn)', group: 'A', waterOff: 1 },
  { name: 'terrain: trivial fragment (512)', group: 'B', parts: TERRAIN_ONLY_BLIT, mask: 512 },
  { name: 'terrain: trivial fragment, flat vertex (512+1024)', group: 'B', parts: TERRAIN_ONLY_BLIT, mask: 512 + 1024 },
  { name: 'terrain: 6 vertices only', group: 'B', parts: { water: false, terrainCount: 6 } },
  { name: 'terrain: no sunShadow (64)', group: 'B', parts: TERRAIN_ONLY_BLIT, mask: 64 },
  { name: 'terrain: no caustic (128)', group: 'B', parts: TERRAIN_ONLY_BLIT, mask: 128 },
  { name: 'terrain: no bump fbm (256)', group: 'B', parts: TERRAIN_ONLY_BLIT, mask: 256 },
  { name: 'terrain: no shadow, caustic, bump (448)', group: 'B', parts: TERRAIN_ONLY_BLIT, mask: 448 },
  { name: 'water: trivial fragment (2048)', group: 'C', mask: 2048 },
  { name: 'water: 6 vertices only', group: 'C', parts: { waterCount: 6 } },
  { name: 'water: fs stage A, slopes and foam texture (2)', group: 'C', mask: 2 },
  { name: 'water: fs stage B, + sky and sparkle (4)', group: 'C', mask: 4 },
  { name: 'water: fs stage C, + refraction and in-scatter (8)', group: 'C', mask: 8 },
  { name: 'water: no foamCover (1)', group: 'C', mask: 1 },
  { name: 'water: no aerial (4096)', group: 'C', mask: 4096 },
  { name: 'water: vs no cascade disp samples (16)', group: 'C', mask: 16 },
  { name: 'water: vs no terrainSample (32)', group: 'C', mask: 32 },
  { name: 'water: vs no disp, no terrainSample (48)', group: 'C', mask: 48 },
  { name: 'water: vs only (trivial fs + no sky/terrain) ', group: 'C', parts: { sky: false, terrain: false }, mask: 2048 },
  { name: 'full (repeat, drift check)', group: 'A' },
];

const stats = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const at = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
  return { n: s.length, median: at(0.5), min: s[0]!, p10: at(0.1), p90: at(0.9), max: s[s.length - 1]!, mean: s.reduce((a, b) => a + b, 0) / s.length };
};

export async function frameCost(h: {
  params: URLSearchParams;
  out: Record<string, unknown>;
  num: (k: string, d: number) => number;
  setup: (withCanvas: boolean, W: number, H: number) => Promise<any>;
  settingsFromQuery: () => any;
  warmUp: (sim: any, s: any, T: number, DT: number) => Promise<number>;
}) {
  const { params, out, num } = h;
  const W = num('w', 640), H = num('h', 360);
  const { device, sim, scene: original, terrain } = await h.setup(false, W, H);
  const s = h.settingsFromQuery();
  const time = await h.warmUp(sim, s, 1, 0.25);
  const cut = await createScene(device, null, W, H, 'rgba8unorm', terrain.texture, { scene: sceneCut, water: waterCut });
  const cam: CameraState = { azimuth: num('az', 2.5), elevation: num('el', 0.08), radius: num('r', 20), height: num('hgt', 6), tx: num('tx', 0), tz: num('tz', 0) };
  const textures = { disp: sim.disp, slope: sim.slope, foam: sim.foamTexture };
  const stateOf = (v: Variant): SceneState => ({ sunElevation: 0.5, sunAzimuth: 2.9, exposure: 1, debug: v.mask ?? 0, waterOff: v.waterOff ?? 0 });
  const latencyReps = num('reps', 30), pipeN = num('pipe', 20), pipeRounds = num('rounds', 3);
  const only = params.get('set')?.split('|');
  const list = VARIANTS.filter((v) => !only || only.includes(v.group));

  const ai = (device.native as any).adapterInfo;
  out.adapter = ai ? `${ai.vendor} / ${ai.architecture} / ${ai.description}` : 'n/a';
  out.userAgent = navigator.userAgent;
  out.size = [W, H];
  out.grid = [params.get('gx') ?? 320, params.get('gy') ?? 180];
  out.terrainMesh = params.get('tg') ?? 384;
  out.camera = cam;
  out.reps = { latency: latencyReps, pipelineFrames: pipeN, pipelineRounds: pipeRounds };

  const build = (v: Variant, timings?: Record<string, number>) => (v.original ? original : cut).frameParts(cam, stateOf(v), s, time, textures, { ...(v.parts ?? {}), timings });

  const fidelity = async () => {
    await (await build({ name: 'a', group: 'A', original: true })).submit();
    const a = new Uint8Array(await original.read());
    await (await build({ name: 'b', group: 'A' })).submit();
    const b = new Uint8Array(await cut.read());
    let worst = 0, differing = 0;
    for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i]! - b[i]!); if (d > 0) differing++; if (d > worst) worst = d; }
    let sum = 0;
    for (let i = 0; i < a.length; i += 4) sum += a[i]! + a[i + 1]! + a[i + 2]!;
    return { bytes: a.length, differing, worstDifference: worst, meanRgb: sum / (a.length / 4 * 3) };
  };
  out.fidelity = await fidelity();

  const coverage = async () => {
    await (await build({ name: 'c1', group: 'A', parts: { water: false } })).submit();
    const depth = await cut.readSceneDepth();
    let terrainPx = 0;
    for (let i = 0; i < depth.length; i += 4) if (depth[i]! < 0.99999) terrainPx++;
    await (await build({ name: 'c2', group: 'A', mask: 2048 })).submit();
    const px = new Uint8Array(await cut.read());
    let waterPx = 0;
    for (let i = 0; i < px.length; i += 4) if (Math.abs(px[i]! - 51) <= 1 && Math.abs(px[i + 1]! - 77) <= 1 && Math.abs(px[i + 2]! - 102) <= 1) waterPx++;
    const total = W * H;
    return { pixels: total, terrainDepthTested: terrainPx / total, waterFragments: waterPx / total };
  };
  out.coverage = await coverage();

  const host: Record<string, number> = {};
  const hostTime = (name: string, f: () => unknown, n = 30) => {
    f();
    const xs: number[] = [];
    for (let i = 0; i < n; i++) { const t0 = performance.now(); f(); xs.push(performance.now() - t0); }
    host[name] = stats(xs).median;
  };
  hostTime('cascadesFor', () => cascadesFor(s));
  hostTime('shoreFor', () => shoreFor(s));
  hostTime('shoalTables', () => shoalTables(s));
  hostTime('opticsFor', () => opticsFor(0.2, s));
  hostTime('atmosphereFor', () => atmosphereFor([0, 1, 0]));
  hostTime('JSON.stringify(ocean)', () => JSON.stringify(s));
  hostTime('perspective+lookAt+mul+invert', () => { const vp = mul(perspective(0.9, W / H, 0.5, 12000), lookAt([0, 6, 20], [0, 2.4, 0])); invert(vp); });
  out.hostMs = host;
  hostTime('paramsFor (settings.ts)', () => paramsFor(s, 1, 0.25));
  const simRows: Record<string, unknown> = {};
  out.simPipelined = simRows;
  const passFns = await sim.passes(s);
  const simCases: [string, () => Promise<unknown>][] = [...Object.entries(passFns) as [string, () => Promise<unknown>][], ['step.all (includes paramsFor and 5 dispatches)', () => sim.step(s, time, 0.25)]];
  for (const [name, f] of simCases) {
    for (let i = 0; i < 5; i++) await f();
    const lat: number[] = [];
    for (let i = 0; i < latencyReps; i++) { const t0 = performance.now(); await f(); lat.push(performance.now() - t0); }
    const pipe: number[] = [];
    for (let r = 0; r < pipeRounds; r++) {
      const n = num('simpipe', 60);
      const t0 = performance.now();
      const ps: Promise<unknown>[] = [];
      for (let i = 0; i < n; i++) ps.push(f());
      await Promise.all(ps);
      pipe.push((performance.now() - t0) / n);
    }
    simRows[name] = { latency: stats(lat), pipelinedMsPerCall: pipe, median: stats(pipe).median };
    console.log(`sim ${name}: submit median ${stats(lat).median.toFixed(2)} ms, pipelined ${stats(pipe).median.toFixed(3)} ms/call`);
  }

  for (let i = 0; i < 25; i++) await (await build({ name: 'w', group: 'A' })).submit();

  const results: Record<string, unknown>[] = [];
  out.results = results;
  for (const v of list) {
    for (let i = 0; i < 3; i++) await (await build(v)).submit();
    const buildMs: number[] = [], lat: number[] = [], sync: number[] = [], total: number[] = [];
    const laps: Record<string, number[]> = {};
    for (let i = 0; i < latencyReps; i++) {
      const timings: Record<string, number> = {};
      const b0 = performance.now();
      const f = await build(v, timings);
      const t0 = performance.now();
      buildMs.push(t0 - b0);
      const pending = f.submit();
      sync.push(performance.now() - t0);
      await pending;
      const t1 = performance.now();
      lat.push(t1 - t0);
      total.push(t1 - b0);
      for (const [k, x] of Object.entries(timings)) (laps[k] ??= []).push(x);
    }
    const pipe: number[] = [];
    for (let r = 0; r < pipeRounds; r++) {
      const frames = [];
      for (let i = 0; i < pipeN; i++) frames.push(await build(v));
      const t0 = performance.now();
      const done = frames.map((f) => f.submit());
      await Promise.all(done);
      pipe.push((performance.now() - t0) / pipeN);
    }
    const row = { name: v.name, group: v.group, mask: v.mask ?? 0, latency: stats(lat), buildMs: stats(buildMs).median, submitSyncMs: stats(sync).median, drawTotal: stats(total), laps: Object.fromEntries(Object.entries(laps).map(([k, x]) => [k, stats(x).median])), pipelined: { perFrameRounds: pipe, median: stats(pipe).median } };
    results.push(row);
    console.log(`${v.group} ${v.name}: submit median ${row.latency.median.toFixed(2)} (min ${row.latency.min.toFixed(2)}, p90 ${row.latency.p90.toFixed(2)}) ms, pipelined ${row.pipelined.median.toFixed(2)} ms/frame, build ${row.buildMs.toFixed(2)} ms, submit() sync part ${row.submitSyncMs.toFixed(2)} ms, build+submit ${row.drawTotal.median.toFixed(2)} ms`);
  }
  out.done = true;
}
