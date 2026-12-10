// One 1920 x 1080 still of a cached scene with the present renderer. The frame is drawn as two
// submissions (sky and terrain; blit and water), after the same warm-up steps as `frametime`.
import { census, hardStop, setPhase } from './census.ts';
import { loadCachedState } from './cacheworld.ts';
import { b64, type Ctx } from './ptcommon.ts';
import type { PostMode } from './scene.ts';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function viewFromQuery(num: (k: string, d: number) => number) {
  const st = { sunElevation: num('sun', 0.5), sunAzimuth: num('saz', 2.9), exposure: num('exp', 4), chlorophyll: num('chl', 0.2), debug: num('debug', 0) };
  const cam = { azimuth: num('az', 2.5), elevation: num('el', 0), radius: num('r', 20), height: num('hgt', 6), tx: num('tx', -300), tz: num('tz', 0), fov: num('fov', 0.9) };
  return { st, cam };
}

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

export async function warmFrames(draw: (parts: object) => Promise<{ submit(): Promise<unknown> }>, extra: object = {}) {
  setPhase('warm');
  const steps = [
    { sky: false, terrain: false, blit: false, water: false },
    { terrain: false, water: false, blit: false },
    { water: false, blit: false },
    { scenePass: false, water: false },
    { scenePass: false, waterCount: 6 * 320 },
    { scenePass: false, waterCount: 6 * 320 * 60 },
    { scenePass: false },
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
  const { st, cam } = viewFromQuery(num);
  const { sim, scene, ocean, time } = await loadCachedState(ctx, W, H, 'rgba8unorm', st, { map: false, open: 0 });
  const textures = () => ({ disp: sim.disp, slope: sim.slope, foam: sim.foamTexture });
  const draw = (parts: object, view = cam, at = time) => scene.frameParts(view, st, ocean, at, textures(), parts);
  await warmFrames(draw, post ? { post, postPass: false } : {});
  if (post) {
    await (await draw({ post, scenePass: false, screenPass: false })).submit();
    await sleep(50);
    await hardStop('post warm-up');
  }
  scene.resetHistory();

  const frame = async (index: number, view = cam, at = time) => {
    const parts = post ? [{ post, index, screenPass: false, postPass: false }, { post, index, scenePass: false, blend }] : [{ screenPass: false }, { scenePass: false }];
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

  const px = (await scene.read()) as Uint8Array;
  const c = await census();
  console.log(`census: ${JSON.stringify(c)}`);
  await hardStop('end of run');
  out.files = { [`still-6-${tag}.png`]: pngOf(px, W, H) };
  if (num('raw', 0) === 1) (out.files as Record<string, string>)[`raw/aa-${tag}.rgba`] = b64(new Float32Array(new Uint8Array(px).buffer));
  out.done = true;
}
