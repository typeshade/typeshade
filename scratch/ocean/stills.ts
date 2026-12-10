// One 1920 x 1080 still of a cached scene with the present renderer. The frame is drawn as two
// submissions (sky and terrain; blit and water), after the same warm-up steps as `frametime`.
import { census, hardStop, setPhase } from './census.ts';
import { loadCachedState } from './cacheworld.ts';
import type { Ctx } from './ptcommon.ts';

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

export async function stills(ctx: Ctx) {
  const { params, out, num } = ctx;
  const W = num('w', 1920), H = num('h', 1080);
  const tag = params.get('tag') ?? 'scene';
  const { st, cam } = viewFromQuery(num);
  const { sim, scene, ocean, time } = await loadCachedState(ctx, W, H, 'rgba8unorm', st, { map: false, open: 0 });
  const textures = { disp: sim.disp, slope: sim.slope, foam: sim.foamTexture };
  const draw = (parts: object) => scene.frameParts(cam, st, ocean, time, textures, parts);
  await warmFrames(draw);
  setPhase('still');
  for (const part of [{ screenPass: false }, { scenePass: false }]) {
    await (await draw(part)).submit();
    await sleep(20);
    await hardStop('still');
  }
  const px = await scene.read();
  const c = await census();
  console.log(`census: ${JSON.stringify(c)}`);
  await hardStop('end of run');
  out.files = { [`still-6-${tag}.png`]: pngOf(px as Uint8Array, W, H) };
  out.done = true;
}
