// One 1920 x 1080 still of a cached scene with the present renderer. The frame is drawn as two
// submissions (sky and terrain; blit and water), after the same warm-up steps as `frametime`.
import { census, hardStop, setPhase } from './census.ts';
import { loadCachedState } from './cacheworld.ts';
import { b64, type Ctx } from './ptcommon.ts';
import { frameSubmissions, waterBands, type PostMode } from './scene.ts';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Marine haze of the daytime stills, as a meteorological range in km (REPORT.md section 19). */
export const VISIBILITY_KM = 50;
/** Display exposure by sun elevation: 6 at the low sun of scene D, 14 from 0.5 rad up (REPORT.md section 19). */
export function exposureFor(sunElevation: number) {
  const f = Math.min(Math.max((sunElevation - 0.08) / 0.42, 0), 1);
  return 6 + 8 * f * f * (3 - 2 * f);
}

export function viewFromQuery(num: (k: string, d: number) => number) {
  const st = { sunElevation: num('sun', 0.5), sunAzimuth: num('saz', 2.9), exposure: num('exp', exposureFor(num('sun', 0.5))), chlorophyll: num('chl', 0.2), sediment: num('sed', 0), surfSediment: num('ssed', 0), debug: num('debug', 0), foamScale: 1, haze: hazeFor(num('vis', VISIBILITY_KM)) };
  const cam = { azimuth: num('az', 2.5), elevation: num('el', 0), radius: num('r', 20), height: num('hgt', 6), tx: num('tx', -300), tz: num('tz', 0), fov: num('fov', 0.9) };
  return { st, cam };
}

/** Whitecap coverage of Monahan and O'Muircheartaigh 1980 (sources/waves.md section 7). */
export const whitecapCoverage = (u10: number) => 3.84e-6 * u10 ** 3.41;
/** Mean drawn opacity per unit of mean foam share (REPORT.md sections 18.4 and 19.4). */
export const FOAM_OPACITY = 0.56;
/**
 * The scale for a running sea, whose mean residual foam the page does not read: a line through the
 * three cached seas (wind 8, 12 and 18 m/s). Not checked against a live simulation.
 */
export function liveFoamScale(u10: number) {
  const [low, high] = u10 < 12 ? [[8, 0.75], [12, 0.84]] : [[12, 0.84], [18, 1.47]];
  const f = (Math.min(Math.max(u10, 8), 18) - low![0]!) / (high![0]! - low![0]!);
  return low![1]! + f * (high![1]! - low![1]!);
}
export const foamScaleFor = (u10: number, meanResidual: number) => whitecapCoverage(u10) / (meanResidual * FOAM_OPACITY);

/** Koschmieder: a meteorological range of `km` has the extinction 3.912 / range; 0 is no haze. */
export const hazeFor = (km: number) => (km > 0 ? 3.912 / (km * 1000) : 0);

export function pngOf(px: Uint8Array | Uint8ClampedArray, W: number, H: number, bgr = false): string {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const data = new Uint8ClampedArray(px);
  if (bgr) for (let i = 0; i < data.length; i += 4) { const t = data[i]!; data[i] = data[i + 2]!; data[i + 2] = t; }
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  c.getContext('2d')!.putImageData(new ImageData(data, W, H), 0, 0);
  return c.toDataURL('image/png').split(',')[1]!;
}

export async function warmFrames(draw: (parts: object) => Promise<{ submit(): Promise<unknown> }>, horizon: number, extra: object = {}) {
  setPhase('warm');
  const steps = [
    { sky: false, terrain: false, blit: false, water: false },
    { terrain: false, water: false, blit: false },
    { water: false, blit: false },
    { scenePass: false, water: false },
    { scenePass: false, waterCount: 6 * 320 },
    { scenePass: false, waterCount: 6 * 320 * 60 },
    ...waterBands(horizon).map((band) => ({ scenePass: false, ...band })),
  ];
  for (const parts of steps) {
    await (await draw({ ...extra, ...parts })).submit();
    await sleep(50);
    await hardStop('frame warm-up');
  }
}

// post=none|fxaa|taa|accum picks the resolve (without it the frame goes straight to the screen).
// n: frames of the accumulation, or of a temporal run on a frozen scene.
// anim=M: M wave steps of dt seconds that end at the cached time; a temporal run draws each one,
// every other run draws only the final state, so all of them show the same instant.
export async function stills(ctx: Ctx) {
  const { params, out, num } = ctx;
  const W = num('w', 1920), H = num('h', 1080);
  const tag = params.get('tag') ?? 'scene';
  const post = (params.get('post') ?? undefined) as PostMode | undefined;
  const anim = num('anim', 0), dt = num('dt', 1 / 60), pan = num('pan', 0);
  const n = num('n', post === 'taa' ? 32 : post === 'accum' ? 64 : 1);
  const blend = params.has('blend') ? num('blend', 0.1) : undefined;
  const filter = params.has('filter') ? num('filter', 0) : undefined;
  const { st, cam } = viewFromQuery(num);
  const coverage = st.debug === 30;
  // dots=x:y,x:y prints the float values of these pixels, one draw per debug view (section 21).
  const dots = (params.get('dots') ?? '').split(',').filter(Boolean).map((p) => p.split(':').map(Number) as [number, number]);
  const { sim, scene, ocean, time, meanResidual } = await loadCachedState(ctx, W, H, coverage || dots.length || params.has('terms') ? 'rgba32float' : 'rgba8unorm', st, { map: false, open: 0 });
  st.foamScale = num('foam', foamScaleFor(ocean.wind, meanResidual));
  console.log(`foam: mean residual ${meanResidual.toFixed(5)}, scale ${st.foamScale.toFixed(3)}`);
  const textures = () => ({ disp: sim.disp, dispPrev: sim.dispPrev, slope: sim.slope, foam: sim.foamTexture });
  // tshift moves the clock of the shore waves; the cached open sea does not change with it.
  const clock = time + num('tshift', 0);
  // wet=1 rebuilds the wet sand of the cache with the swash of this build, over its last 24 s.
  if (num('wet', 0) === 1) {
    setPhase('wet');
    await scene.wetInit(ocean);
    for (let k = 96; k >= 1; k--) await scene.wetStep(ocean, clock - (k - 1) * 0.25, 0.25);
    await hardStop('wet');
  }
  const draw = (parts: object, view = cam, at = clock) => scene.frameParts(view, st, ocean, at, textures(), parts);
  const horizon = scene.horizonOf(cam, st, ocean);
  await warmFrames(draw, horizon, post ? { post, postPass: false } : {});
  if (post) {
    await (await draw({ post, scenePass: false, screenPass: false })).submit();
    await sleep(50);
    await hardStop('post warm-up');
  }
  scene.resetHistory();
  // terms=29,31 writes each of these debug views of one frame as floats, for tools/shoreterms.py.
  const terms = (params.get('terms') ?? '').split(',').filter(Boolean).map(Number);

  const frame = async (index: number, view = cam, at = clock) => {
    const parts = frameSubmissions(horizon).map((band) => (post ? { ...band, post, index, blend, filter } : band));
    let busy = 0;
    for (const part of parts) {
      const f = await draw(part, view, at);
      const t0 = performance.now();
      await f.submit();
      busy += performance.now() - t0;
    }
    if (post) scene.endFrame(view, st, ocean);
    await sleep(busy * 0.45);
    await hardStop('still');
  };

  setPhase('still');
  if (terms.length) {
    const files: Record<string, string> = {};
    for (const debug of terms) {
      st.debug = debug;
      await frame(0);
      files[`raw/term-${tag}-${debug}.f32`] = b64(Float32Array.from(await scene.readColorFloats()));
    }
    console.log(`census: ${JSON.stringify(await census())}`);
    await hardStop('end of run');
    out.files = files;
    out.done = true;
    return;
  }
  if (dots.length) {
    const values: Record<string, number[][]> = {};
    for (const debug of [29, 40, 41, 42, 43, 44]) {
      st.debug = debug;
      await frame(0);
      const f = Float32Array.from(await scene.readColorFloats());
      values[debug] = dots.map(([x, y]) => [...f.subarray((y * W + x) * 4, (y * W + x) * 4 + 4)]);
    }
    st.debug = 0;
    const inputs = { dots, values, view: scene.view(cam, st, ocean, clock, 0), haze: st.haze, chlorophyll: st.chlorophyll, ocean, materials: scene.M };
    const text = (v: unknown) => btoa(JSON.stringify(v, (_, x) => (ArrayBuffer.isView(x) ? Array.from(x as Float32Array) : x)));
    const wet = Float32Array.from(await scene.wetTexture().readFloats());
    console.log(`census: ${JSON.stringify(await census())}`);
    await hardStop('end of run');
    out.files = { [`raw/dots-${tag}.json`]: text(inputs), [`raw/dots-${tag}-wet.f32`]: b64(wet) };
    out.done = true;
    return;
  }
  if (anim > 0) {
    await sim.bake(ocean);
    for (let k = 0; k < anim; k++) {
      const at = time - (anim - 1 - k) * dt;
      setPhase('sim');
      await sim.step(ocean, at, dt);
      setPhase('still');
      if (post === 'taa') await frame(k, { ...cam, azimuth: cam.azimuth - (anim - 1 - k) * dt * pan }, at);
    }
    if (post !== 'taa') for (let i = 0; i < n; i++) await frame(i);
  } else for (let i = 0; i < n; i++) await frame(i);

  if (coverage) {
    // The mean of the foam cover of the pixels, over a view of open deep water.
    const f = Float32Array.from(await scene.readColorFloats());
    let sum = 0, some = 0;
    for (let i = 0; i < f.length; i += 4) { sum += f[i]!; if (f[i]! > 0.1) some++; }
    const u = ocean.wind;
    const line = `coverage ${tag}: wind ${u} m/s, mean cover ${((400 * sum) / f.length).toFixed(3)}%, pixels above 0.1 ${((400 * some) / f.length).toFixed(3)}%, Monahan and O'Muircheartaigh 1980 ${(100 * 3.84e-6 * u ** 3.41).toFixed(3)}%`;
    console.log(line);
    console.log(`census: ${JSON.stringify(await census())}`);
    await hardStop('end of run');
    out.files = { [`coverage-${tag}.txt`]: btoa(line + '\n') };
    out.done = true;
    return;
  }
  // sweep=exposure:visibilityKm,... draws more variants from the same upload, for tuning.
  const swept: Record<string, string> = {};
  for (const item of (params.get('sweep') ?? '').split(',').filter(Boolean)) {
    const [e, v] = item.split(':').map(Number);
    st.exposure = e!;
    st.haze = hazeFor(v!);
    scene.resetHistory();
    setPhase('still');
    for (let i = 0; i < n; i++) await frame(i);
    swept[`raw/sweep-${tag}-e${e}-v${v}.png`] = pngOf((await scene.read()) as Uint8Array, W, H);
  }
  const px = (await scene.read()) as Uint8Array;
  const c = await census();
  console.log(`census: ${JSON.stringify(c)}`);
  await hardStop('end of run');
  out.files = Object.keys(swept).length ? swept : { [`still-${num('part', 7)}-${tag}.png`]: pngOf(px, W, H) };
  if (num('raw', 0) === 1) (out.files as Record<string, string>)[`raw/aa-${tag}.rgba`] = b64(new Float32Array(new Uint8Array(px).buffer));
  out.done = true;
}
