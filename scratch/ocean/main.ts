import { createDevice, createSim, DEFAULTS, N, type OceanSettings } from './sim.ts';
import { census, hardStop, installCensus, setPhase } from './census.ts';
import { createScene, frameSubmissions, type CameraState, type SceneState } from './scene.ts';
import { createTerrain } from './terragen.ts';
import { validate } from './validate.ts';
import { waveDiag } from './wavediag.ts';
import { TERRAIN, TERRAIN_N } from './settings.ts';
import { reference } from './reference.ts';
import { refcheck } from './refcheck.ts';
import { errorMap } from './errormap.ts';
import { prepare } from './prepare.ts';
import { frameTime } from './frametime.ts';
import { motion } from './motion.ts';
import { shimmer } from './shimmer.ts';
import { taaCheck } from './taacheck.ts';
import { askForTimestamps } from './gputime.ts';
import { exposureFor, hazeFor, liveFoamScale, stills, VISIBILITY_KM, warmFrames } from './stills.ts';
import { loadCachedState } from './cacheworld.ts';
import type { TerrainPace } from './terragen.ts';

const params = new URLSearchParams(location.search);
const mode = params.get('mode') ?? 'interactive';
const out: Record<string, unknown> = {};
(window as any).__out = out;
const num = (k: string, d: number) => Number(params.get(k) ?? d);

function b64(f32: Float32Array): string {
  const u = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

async function layer1() {
  const device = await createDevice({ prefer: ['webgpu', 'webgl2'] });
  out.tier = device.tier;
  const sim = await createSim(device);
  await sim.bake(DEFAULTS);
  out.h0 = b64(Float32Array.from(await sim.h0.read()));
  await sim.step(DEFAULTS, 1.7, 1 / 60);
  out.spec = b64(Float32Array.from(await sim.spec.read()));
  const d = await sim.disp.readFloats?.();
  if (d) out.disp = b64(Float32Array.from(d));
  out.N = N;
  out.done = true;
}

function settingsFromQuery(): OceanSettings {
  const s: Record<string, unknown> = { ...DEFAULTS };
  for (const k of Object.keys(s)) if (params.has(k)) s[k] = Number(params.get(k));
  return s as never as OceanSettings;
}

async function setup(withCanvas: boolean, W: number, H: number, format?: string, opts: TerrainPace & { skipTerrain?: boolean } = {}) {
  if (params.get('ts') === '1') askForTimestamps();
  const device = await createDevice({ prefer: ['webgpu', 'webgl2'] });
  out.tier = device.tier;
  installCensus(device);
  let ctx: unknown = null;
  let fmt = format ?? 'rgba8unorm';
  if (withCanvas) {
    const canvas = document.getElementById('c') as HTMLCanvasElement;
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('webgpu')!;
    fmt = navigator.gpu.getPreferredCanvasFormat();
    g.configure({ device: device.native, format: fmt });
    ctx = g;
  }
  const sim = await createSim(device);
  const terrain = await createTerrain(device);
  const t0 = performance.now();
  if (!opts.skipTerrain) await terrain.generate(terrainFromQuery(), undefined, opts);
  out.terrainMs = performance.now() - t0;
  const scene = await createScene(device, ctx, W, H, fmt, terrain.texture);
  return { device, sim, scene, terrain };
}

async function warmUp(sim: Awaited<ReturnType<typeof setup>>['sim'], s: OceanSettings, T: number, DT: number, after?: (time: number) => Promise<unknown>) {
  let time = 0;
  await sim.bake(s);
  const t0 = performance.now();
  while (time < T) {
    time += DT;
    await sim.step(s, time, DT);
    if (after) await after(time);
  }
  out.simMsPerStep = (performance.now() - t0) / Math.max(1, T / DT);
  return time;
}

async function render() {
  const W = num('w', 960), H = num('h', 540);
  const DT = num('dt', 0.25);
  const sunState: SceneState = { sunElevation: num('sun', 0.5), sunAzimuth: num('saz', 2.9), exposure: num('exp', 4) };
  let sim: any, scene: any, terrain: any, s: OceanSettings, time: number;
  if (params.has('cache')) {
    ({ sim, scene, terrain, ocean: s, time } = await loadCachedState({ params, out, num, setup, warmUp, findBeach, settingsFromQuery } as never, W, H, undefined, sunState, { map: false, open: 0 }) as any);
  } else {
    ({ sim, scene, terrain } = await setup(false, W, H));
    s = settingsFromQuery();
    time = await warmUp(sim, s, num('t', 6), DT, (t) => scene.surfStep(s, t, DT, { disp: sim.disp, slope: sim.slope }));
    await scene.wetInit(s);
    for (let t = Math.max(0, time - num('wetT', 12)); t < time; t += DT) await scene.wetStep(s, t + DT, DT);
  }
  const cam: CameraState = { azimuth: num('az', 2.5), elevation: num('el', 0.08), radius: num('r', 20), height: num('hgt', 6), tx: num('tx', -300), tz: num('tz', 0), fov: num('fov', 0.9) };
  if (params.has('beach')) {
    const b = await findBeach(terrain, s.windAngle);
    out.beach = b;
    const off = num('off', 0), along = num('along', 0);
    cam.tx = b.at[0]! + b.sea[0]! * off - b.sea[1]! * along;
    cam.tz = b.at[1]! + b.sea[1]! * off + b.sea[0]! * along;
    cam.azimuth = Math.atan2(b.sea[0]!, b.sea[1]!) + num('az', 0);
  }
  const st: SceneState = { sunElevation: num('sun', 0.5), sunAzimuth: num('saz', 2.9), exposure: num('exp', 4), debug: num('debug', 0), waterOff: num('nowater', 0), fadeOff: num('fadeoff', 0), chlorophyll: num('chl', 0.2) };
  const t0 = performance.now();
  await scene.draw(cam, st, s, time, { disp: sim.disp, slope: sim.slope, foam: sim.foamTexture });
  out.drawMs = performance.now() - t0;
  const surf = await scene.surfTexture().readFloats();
  let nb = 0, na = 0, nr = 0;
  for (let i = 0; i < surf.length; i += 4) { if (surf[i + 2]! > 0.05) nb++; if (surf[i]! > 0.05) na++; if (surf[i + 1]! > 0.05) nr++; }
  out.surfCells = { breaking: nb, active: na, residual: nr, total: surf.length / 4 };
  out.light = await scene.lightFor(st);
  const px = await scene.read();
  const c = document.getElementById('p') as HTMLCanvasElement;
  c.width = W; c.height = H;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px), W, H), 0, 0);
  if (params.has('pixels')) {
    const at: number[][] = [[0.1, 0.15], [0.5, 0.15], [0.9, 0.15], [0.1, 0.45], [0.5, 0.45], [0.9, 0.45], [0.1, 0.8], [0.5, 0.8], [0.9, 0.8], [0.5, 0.97]];
    out.pixelPoints = at.map(([u, v]) => { const x = Math.floor(u! * W), y = Math.floor(v! * H), i = (y * W + x) * 4; return { x, y, rgb: [px[i]!, px[i + 1]!, px[i + 2]!] }; });
  }
  if (params.has('png')) out.png = c.toDataURL('image/png');
  out.rendered = true;
  out.done = true;
}

async function bench() {
  const W = num('w', 640), H = num('h', 360);
  const { device, sim, scene } = await setup(false, W, H);
  const s = settingsFromQuery();
  const time = await warmUp(sim, s, 1, 0.25);
  const cam: CameraState = { azimuth: 2.5, elevation: 0.08, radius: 20, height: 6 };
  const st: SceneState = { sunElevation: 0.5, sunAzimuth: 2.9, exposure: 1 };
  const reps = num('reps', 5);
  const time1 = async (name: string, f: () => Promise<unknown>) => {
    await f();
    const t0 = performance.now();
    for (let i = 0; i < reps; i++) await f();
    out[name] = (performance.now() - t0) / reps;
  };
  const passes = await sim.passes(s);
  for (const [name, f] of Object.entries(passes)) await time1(`pass.${name}`, f);
  await time1('sim.step.all', () => sim.step(s, time, 0.25));
  await time1('draw.frame', () => scene.draw(cam, st, s, time, { disp: sim.disp, slope: sim.slope, foam: sim.foamTexture }));
  await time1('empty.frame', () => device.frame().submit());
  const ai = (device.native as any).adapterInfo;
  out.adapter = ai ? `${ai.vendor} / ${ai.architecture} / ${ai.description}` : 'n/a';
  out.size = [W, H];
  out.grid = [params.get('gx') ?? 320, params.get('gy') ?? 180];
  out.done = true;
}

function terrainFromQuery() {
  const s: Record<string, number> = { ...TERRAIN };
  for (const k of Object.keys(s)) if (params.has(k)) s[k] = Number(params.get(k));
  return s as never as typeof TERRAIN;
}

async function findBeach(terrain: { texture: { readFloats(): Promise<Float32Array> } }, windAngle: number) {
  const px = await terrain.texture.readFloats();
  const n = TERRAIN_N, cell = TERRAIN.cell;
  let best = -1e9, at = [0, 0], sea = [1, 0];
  const d = (x: number, y: number) => px[(y * n + x) * 4 + 2]!;
  for (let y = 8; y < n - 8; y += 2) for (let x = 8; x < n - 8; x += 2) {
    const i = (y * n + x) * 4;
    if (Math.abs(px[i]!) > 0.4 || px[i + 1]! < 0.9) continue;
    const gx = d(x - 6, y) - d(x + 6, y), gy = d(x, y - 6) - d(x, y + 6);
    const gl = Math.hypot(gx, gy);
    if (gl < 30) continue;
    const landBehind = px[((y - Math.round((gy / gl) * 20)) * n + (x - Math.round((gx / gl) * 20))) * 4]!;
    const score = -(gx * Math.cos(windAngle) + gy * Math.sin(windAngle)) / gl + (landBehind < 12 ? 0.3 : 0) + (gl > 44 ? 0.3 : 0);
    if (score > best) { best = score; at = [(x + 0.5 - n / 2) * cell, (y + 0.5 - n / 2) * cell]; sea = [gx / gl, gy / gl]; }
  }
  return { at, sea, score: best };
}

async function terrainMap() {
  const device = await createDevice({ prefer: ['webgpu', 'webgl2'] });
  const terrain = await createTerrain(device);
  const s = terrainFromQuery();
  const t0 = performance.now();
  await terrain.generate(s, (m) => console.log(m));
  out.generateMs = performance.now() - t0;
  out.timings = terrain.timings;
  const px = await terrain.texture.readFloats();
  const n = TERRAIN_N;
  const c = document.getElementById('p') as HTMLCanvasElement;
  c.width = n * 2; c.height = n;
  const img = new ImageData(n * 2, n);
  let lo = 1e9, hi = -1e9, land = 0, nan = 0;
  for (let i = 0; i < n * n; i++) {
    const h = px[i * 4]!, sand = px[i * 4 + 1]!, d = px[i * 4 + 2]!;
    if (!Number.isFinite(h)) nan++;
    lo = Math.min(lo, h); hi = Math.max(hi, h); if (h > 0) land++;
    const x = i % n, y = (i / n) | 0;
    const hx = (px[(y * n + Math.min(x + 1, n - 1)) * 4]! - px[(y * n + Math.max(x - 1, 0)) * 4]!) / 8;
    const hy = (px[(Math.min(y + 1, n - 1) * n + x) * 4]! - px[(Math.max(y - 1, 0) * n + x) * 4]!) / 8;
    const shade = Math.max(0.15, (1 - hx * 1.2 - hy * 0.8) / Math.hypot(1, hx, hy) * 0.8);
    let r, g, b;
    if (h < 0) { const t = Math.min(1, -h / 40); r = 190 - 170 * t; g = 215 - 140 * t; b = 225 - 80 * t; if (Math.abs(((-h) % 2) - 1) > 0.93) { r *= 0.8; g *= 0.8; b *= 0.8; } }
    else { const t = Math.min(1, h / 120); r = (110 + 120 * t) * shade; g = (150 + 60 * t) * shade; b = (90 + 110 * t) * shade; }
    img.data.set([r, g, b, 255], (y * n * 2 + x) * 4);
    const j = (y * n * 2 + n + x) * 4;
    img.data.set([sand * 255, Math.min(255, Math.abs(d) * 1.2), h > 0 ? 80 : 0, 255], j);
  }
  c.getContext('2d')!.putImageData(img, 0, 0);
  out.png = c.toDataURL('image/png');
  out.heightRange = [lo, hi]; out.landFraction = land / (n * n); out.nan = nan;
  out.beach = await findBeach(terrain, settingsFromQuery().windAngle);
  out.files = { 'terrain.f32': b64(Float32Array.from(px)) };
  const row = (n / 2) | 0; const prof: number[] = [];
  for (let x = 0; x < n; x += 4) prof.push(Math.round(px[(row * n + x) * 4]! * 10) / 10);
  out.profile = prof.join(' ');
  out.done = true;
}

async function foamScan() {
  const device = await createDevice({ prefer: ['webgpu', 'webgl2'] });
  const sim = await createSim(device);
  const rows: unknown[] = [];
  const thresholds = (params.get('th') ?? '0.2,0.35,0.5,0.65').split(',').map(Number);
  for (const foamThreshold of thresholds) {
    const s = { ...settingsFromQuery(), foamThreshold };
    await sim.bake(s);
    const steps = num('steps', 40), DT = 0.5;
    for (let i = 1; i <= steps; i++) await sim.step(s, i * DT, DT);
    const px = await sim.foamTexture.readFloats();
    let residual = 0, folded = 0, below = 0, minJ = 1e9;
    const n = px.length / 4;
    for (let i = 0; i < n; i++) {
      residual += px[i * 4 + 1]!;
      const j = px[i * 4 + 2]!;
      if (j < 0) folded++;
      if (j < foamThreshold) below++;
      minJ = Math.min(minJ, j);
    }
    const row = { wind: s.wind, foamThreshold, coverage: residual / n, instantBelow: below / n, folded: folded / n, minJ, monahan: 3.84e-6 * s.wind ** 3.41 };
    rows.push(row);
    console.log(JSON.stringify(row));
  }
  out.foamScan = rows;
  out.done = true;
}

async function interactive() {
  const W = 1280, H = 720;
  const { sim, scene } = await setup(true, W, H);
  let s = { ...DEFAULTS };
  await sim.bake(s);
  const cam: CameraState = { azimuth: 2.5, elevation: 0.08, radius: 20, height: 6 };
  const st: SceneState = { sunElevation: 0.5, sunAzimuth: 2.9, exposure: exposureFor(0.5), haze: hazeFor(VISIBILITY_KM) };
  let index = 0;
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  let drag = false;
  canvas.addEventListener('pointerdown', () => (drag = true));
  window.addEventListener('pointerup', () => (drag = false));
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    cam.azimuth -= e.movementX * 0.005;
    cam.elevation = Math.max(-0.05, Math.min(1.2, cam.elevation + e.movementY * 0.005));
  });
  canvas.addEventListener('wheel', (e) => (cam.radius = Math.max(4, Math.min(80, cam.radius * (1 + e.deltaY * 0.001)))));
  const slider = (id: string, f: (v: number) => void) => document.getElementById(id)!.addEventListener('input', (e) => f(Number((e.target as HTMLInputElement).value)));
  slider('wind', (v) => { s = { ...s, wind: v }; void sim.bake(s); });
  slider('sun', (v) => (st.sunElevation = v));
  // The first draw of each pipeline is slow, so it is made in steps, as in the stills.
  // frames=N stops after N frames and reports every submission, with a rest after each frame.
  const limit = num('frames', 0);
  setPhase('sim');
  await sim.step(s, 1 / 60, 1 / 60);
  const textures = () => ({ disp: sim.disp, dispPrev: sim.dispPrev, slope: sim.slope, foam: sim.foamTexture });
  await warmFrames((parts) => scene.frameParts(cam, st, s, 0, textures(), parts), scene.horizonOf(cam, st, s), { post: 'taa', postPass: false });
  await (await scene.frameParts(cam, st, s, 0, textures(), { post: 'taa', scenePass: false, screenPass: false })).submit();
  scene.resetHistory();
  let last = performance.now(), time = 0;
  const frame = async () => {
    const began = performance.now();
    setPhase('sim');
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
    last = now; time += dt;
    await sim.step(s, time, dt);
    st.foamScale = liveFoamScale(s.wind);
    setPhase('frame');
    // The submissions of the frame time of REPORT.md section 20.0, so that none passes 10 ms.
    for (const part of frameSubmissions(scene.horizonOf(cam, st, s))) {
      await (await scene.frameParts(cam, st, s, time, textures(), { ...part, post: 'taa', index })).submit();
    }
    scene.endFrame(cam, st, s);
    index++;
    if (limit > 0) {
      await hardStop('demo');
      if (index >= limit) {
        console.log(`census: ${JSON.stringify(await census())}`);
        out.done = true;
        return;
      }
      await new Promise<void>((r) => setTimeout(r, (performance.now() - began) * 0.45));
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

(async () => {
  try {
    if (mode === 'layer1') await layer1();
    else if (mode === 'render') await render();
    else if (mode === 'bench' || mode === 'framecost') throw new Error(`mode ${mode} submits frames back to back and is disabled; it was removed from use after the unpaced run of 2026-12-09 (REPORT.md section 11.6)`);
    else if (mode === 'reference') await reference({ params, out, num, setup, warmUp, findBeach, settingsFromQuery } as never);
    else if (mode === 'errormap') await errorMap({ params, out, num, setup, warmUp, findBeach, settingsFromQuery } as never);
    else if (mode === 'frametime') await frameTime({ params, out, num, setup, warmUp, findBeach, settingsFromQuery } as never);
    else if (mode === 'shimmer') await shimmer({ params, out, num, setup, warmUp, findBeach, settingsFromQuery } as never);
    else if (mode === 'taacheck') await taaCheck({ params, out, num, setup, warmUp, findBeach, settingsFromQuery } as never);
    else if (mode === 'motion') await motion({ params, out, num, setup, warmUp, findBeach, settingsFromQuery } as never);
    // The upload of a cached state with its map, and nothing else (REPORT.md section 28).
    else if (mode === 'upload') { await loadCachedState({ params, out, num, setup, warmUp, findBeach, settingsFromQuery } as never, 640, 360, undefined, { sunElevation: num('sun', 0.5), sunAzimuth: num('saz', 2.9) }, { map: true, open: 0 }); out.done = true; }
    else if (mode === 'stills') await stills({ params, out, num, setup, warmUp, findBeach, settingsFromQuery } as never);
    else if (mode === 'refcheck') await refcheck({ params, out, num, setup, warmUp, findBeach, settingsFromQuery } as never);
    else if (mode === 'prepare') await prepare({ params, out, num, setup, warmUp, findBeach, settingsFromQuery, terrainFromQuery } as never);
    else if (mode === 'terrain') await terrainMap();
    else if (mode === 'foamscan') await foamScan();
    else if (mode === 'wavediag') { const r = await waveDiag(num('wind', 12), (l) => console.log(l)); out.diag = r.out; out.pngs = { 'diag-height-map.png': r.top, 'diag-spectrum.png': r.spectrum, 'diag-cross-section.png': r.section }; out.done = true; }
    else if (mode === 'validate') { out.validation = await validate((l) => console.log(l)); out.done = true; }
    else await interactive();
  } catch (e) {
    out.error = String((e as Error)?.stack ?? e);
    out.done = true;
  }
})();
