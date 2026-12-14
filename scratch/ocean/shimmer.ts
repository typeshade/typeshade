// The shimmer of a still camera (REPORT.md section 30): the sea runs on in steps of 1/60 s, the
// frame is the displayed one (temporal AA, tone mapped, 8 bit), and every water pixel keeps the
// variance of its luminance over the frames. v=mask[:near],... repeats the run with these skip
// masks of the water shader and this near weight of the temporal resolve. anim=0 freezes the sea.
import { census, hardStop, setPhase } from './census.ts';
import { loadCachedState } from './cacheworld.ts';
import type { Ctx } from './ptcommon.ts';
import { frameSubmissions } from './scene.ts';
import { foamScaleFor, pngOf, viewFromQuery, warmFrames } from './stills.ts';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const WARM = 24;

export async function shimmer(ctx: Ctx) {
  const { params, out, num } = ctx;
  const W = 1920, H = 1080, N = W * H;
  const tag = params.get('tag') ?? 'shimmer';
  // truth=N draws every step as the mean of N jittered samples: the change that the sea itself makes.
  const truth = num('truth', 0);
  const frames = num('frames', 32), dt = 1 / 60, anim = num('anim', 1) === 1;
  const variants = (params.get('v') ?? '0').split(',').map((s) => s.split(':').map(Number) as [number, number?, number?]);
  const { st, cam } = viewFromQuery(num);
  const { sim, scene, ocean, time, meanResidual } = await loadCachedState(ctx, W, H, 'rgba8unorm', st, { map: false, open: 0 });
  st.foamScale = foamScaleFor(ocean.wind, meanResidual);
  const textures = () => ({ disp: sim.disp, dispPrev: sim.dispPrev, slope: sim.slope, foam: sim.foamTexture });
  if (num('wet', 0) === 1) {
    setPhase('wet');
    await scene.wetInit(ocean);
    for (let k = 96; k >= 1; k--) await scene.wetStep(ocean, time - (k - 1) * 0.25, 0.25);
    await hardStop('wet');
  }
  const draw = (parts: object, at: number) => scene.frameParts(cam, st, ocean, at, textures(), parts);
  const horizon = scene.horizonOf(cam, st, ocean);
  await warmFrames((p) => draw(p, time), horizon);
  await warmFrames((p) => draw(p, time), horizon, { post: 'taa', postPass: false });
  await (await draw({ post: 'taa', scenePass: false, screenPass: false }, time)).submit();
  await sleep(50);
  await hardStop('post warm-up');

  let index = 0, burst = performance.now();
  const frame = async (at: number, near?: number, filter?: number, plain = false) => {
    const parts = frameSubmissions(horizon).map((band) => (plain ? band : { ...band, post: truth ? ('accum' as const) : ('taa' as const), index, near, filter }));
    let busy = 0;
    for (const part of parts) {
      const f = await draw(part, at);
      const t0 = performance.now();
      await f.submit();
      busy += performance.now() - t0;
    }
    if (!plain) {
      scene.endFrame(cam, st, ocean);
      index++;
    }
    await sleep(busy * 0.45);
    await hardStop('shimmer');
    if (performance.now() - burst > 2000) {
      await sleep(850);
      burst = performance.now();
    }
  };
  const read = async () => {
    setPhase('read');
    const px = (await scene.read()) as Uint8Array;
    setPhase('shimmer');
    return px;
  };

  // The water mask: the pixels that the water changes.
  setPhase('shimmer');
  await frame(time, undefined, undefined, true);
  const wet = await read();
  (st as { waterOff?: number }).waterOff = 1;
  await frame(time, undefined, undefined, true);
  const dry = await read();
  (st as { waterOff?: number }).waterOff = 0;
  const mask = new Uint8Array(N);
  let water = 0;
  for (let i = 0; i < N; i++) {
    const o = i * 4;
    if (wet[o] !== dry[o] || wet[o + 1] !== dry[o + 1] || wet[o + 2] !== dry[o + 2]) { mask[i] = 1; water++; }
  }

  const lines = [`shimmer ${tag}: ${W}x${H}, ${frames} frames after ${WARM}, sea ${anim ? 'running' : 'frozen'}${truth ? `, each step ${truth} samples` : ''}, water pixels ${water}; luminance 0..255 of the displayed frame`];
  const files: Record<string, string> = {};
  for (const [skip, near, filter] of variants) {
    (st as { skip?: number }).skip = skip;
    scene.resetHistory();
    index = 0;
    if (anim) await sim.bake(ocean);
    const sum = new Float64Array(N), square = new Float64Array(N), a = new Float32Array(N), b = new Float32Array(N);
    let second = 0;
    for (let k = -WARM; k < frames; k++) {
      const at = anim ? time + (k + WARM + 1) * dt : time;
      if (anim) {
        setPhase('sim');
        await sim.step(ocean, at, dt);
        setPhase('shimmer');
      }
      if (truth) {
        if (k < 0) continue;
        scene.resetHistory();
        for (index = 0; index < truth; ) await frame(at, near, filter);
      } else await frame(at, near, filter);
      if (k < 0) continue;
      const px = await read();
      for (let i = 0; i < N; i++) {
        if (!mask[i]) continue;
        const l = 0.2126 * px[i * 4]! + 0.7152 * px[i * 4 + 1]! + 0.0722 * px[i * 4 + 2]!;
        sum[i]! += l;
        square[i]! += l * l;
        if (k >= 2) second += Math.abs(l - 2 * b[i]! + a[i]!);
        a[i] = b[i]!;
        b[i] = l;
      }
    }
    let variance = 0, mean = 0, strong = 0;
    const heat = new Uint8ClampedArray(N * 4);
    for (let i = 0; i < N; i++) {
      if (!mask[i]) continue;
      const m = sum[i]! / frames, v = Math.max(square[i]! / frames - m * m, 0);
      variance += v;
      mean += m;
      const s = Math.sqrt(v);
      if (s > 6) strong++;
      // Black, red, yellow, white at a standard deviation of 0, 8, 16, 24.
      heat[i * 4] = (255 * s) / 8;
      heat[i * 4 + 1] = (255 * (s - 8)) / 8;
      heat[i * 4 + 2] = (255 * (s - 16)) / 8;
    }
    const name = `${skip}${near === undefined ? '' : `n${near}`}${filter === undefined ? '' : `k${filter}`}`;
    const line = `skip ${skip} near ${near ?? 0.5} filter ${filter ?? 2.29}: variance ${(variance / water).toFixed(2)}, second difference ${(second / water / (frames - 2)).toFixed(3)}, pixels with deviation above 6 ${((100 * strong) / water).toFixed(2)}%, mean ${(mean / water).toFixed(2)}`;
    lines.push(line);
    console.log(line);
    files[`raw/heat-${tag}-${name}.png`] = pngOf(heat, W, H);
  }
  console.log(lines[0]);
  console.log(`census: ${JSON.stringify(await census())}`);
  await hardStop('end of run');
  out.files = { [`shimmer-${tag}.txt`]: btoa(lines.join('\n') + '\n'), ...files };
  out.done = true;
}
