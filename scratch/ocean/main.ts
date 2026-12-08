import { createRuntime, createSim, DEFAULTS, N, type OceanSettings } from './sim.ts';
import { createScene, type CameraState, type SceneState } from './scene.ts';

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
  const rt = await createRuntime();
  out.tier = rt.tier;
  const sim = await createSim(rt);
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
  return { ...DEFAULTS, wind: num('wind', DEFAULTS.wind), choppy: num('choppy', DEFAULTS.choppy), foamBias: num('fb', DEFAULTS.foamBias), foamGain: num('fg', DEFAULTS.foamGain) };
}

async function setup(withCanvas: boolean, W: number, H: number) {
  const rt = await createRuntime();
  out.tier = rt.tier;
  let ctx: unknown = null;
  let fmt = 'rgba8unorm';
  if (withCanvas) {
    const canvas = document.getElementById('c') as HTMLCanvasElement;
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('webgpu')!;
    fmt = navigator.gpu.getPreferredCanvasFormat();
    g.configure({ device: (rt as any).device, format: fmt });
    ctx = g;
  }
  const sim = await createSim(rt);
  const scene = await createScene(rt, ctx, W, H, fmt);
  return { rt, sim, scene };
}

async function warmUp(sim: Awaited<ReturnType<typeof setup>>['sim'], s: OceanSettings, T: number, DT: number) {
  let time = 0;
  await sim.bake(s);
  const t0 = performance.now();
  while (time < T) {
    time += DT;
    await sim.step(s, time, DT);
  }
  out.simMsPerStep = (performance.now() - t0) / Math.max(1, T / DT);
  return time;
}

async function render() {
  const W = num('w', 960), H = num('h', 540);
  const { sim, scene } = await setup(false, W, H);
  const s = settingsFromQuery();
  const time = await warmUp(sim, s, num('t', 6), num('dt', 0.25));
  const cam: CameraState = { azimuth: num('az', 2.5), elevation: num('el', 0.08), radius: num('r', 20), height: num('hgt', 6), tx: num('tx', -300), tz: num('tz', 0) };
  const st: SceneState = { sunElevation: num('sun', 0.5), sunAzimuth: num('saz', 2.9), turbidity: num('turb', 3), exposure: num('exp', 1) };
  const t0 = performance.now();
  await scene.draw(cam, st, time, { disp: sim.disp, slope: sim.slope, foam: sim.foamTexture });
  out.drawMs = performance.now() - t0;
  const px = await scene.read();
  const c = document.getElementById('p') as HTMLCanvasElement;
  c.width = W; c.height = H;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px), W, H), 0, 0);
  out.rendered = true;
  out.done = true;
}

async function bench() {
  const W = num('w', 640), H = num('h', 360);
  const { rt, sim, scene } = await setup(false, W, H);
  const s = settingsFromQuery();
  const time = await warmUp(sim, s, 1, 0.25);
  const cam: CameraState = { azimuth: 2.5, elevation: 0.08, radius: 20, height: 6 };
  const st: SceneState = { sunElevation: 0.5, sunAzimuth: 2.9, turbidity: 3, exposure: 1 };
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
  await time1('draw.frame', () => scene.draw(cam, st, time, { disp: sim.disp, slope: sim.slope, foam: sim.foamTexture }));
  await time1('empty.frame', () => rt.frame().submit());
  const ai = (rt as any).device.adapterInfo;
  out.adapter = ai ? `${ai.vendor} / ${ai.architecture} / ${ai.description}` : 'n/a';
  out.size = [W, H];
  out.grid = [params.get('gx') ?? 320, params.get('gy') ?? 180];
  out.done = true;
}

async function interactive() {
  const W = 1280, H = 720;
  const { sim, scene } = await setup(true, W, H);
  let s = { ...DEFAULTS };
  await sim.bake(s);
  const cam: CameraState = { azimuth: 2.5, elevation: 0.08, radius: 20, height: 6 };
  const st: SceneState = { sunElevation: 0.5, sunAzimuth: 2.9, turbidity: 3, exposure: 1 };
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
  let last = performance.now(), time = 0;
  const frame = async () => {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
    last = now; time += dt;
    await sim.step(s, time, dt);
    await scene.draw(cam, st, time, { disp: sim.disp, slope: sim.slope, foam: sim.foamTexture });
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

(async () => {
  try {
    if (mode === 'layer1') await layer1();
    else if (mode === 'render') await render();
    else if (mode === 'bench') await bench();
    else await interactive();
  } catch (e) {
    out.error = String((e as Error)?.stack ?? e);
    out.done = true;
  }
})();
