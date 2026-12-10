// Frame cost of the present renderer alone, from a cached world: one scene draw per frame, no
// simulation step. Each frame is timed around `await submit()`, which has a floor of a few
// milliseconds (REPORT.md section 11.4); the floor is measured with frames that only clear.
import { census, hardStop, setPhase } from './census.ts';
import { loadCachedState } from './cacheworld.ts';
import type { Ctx } from './ptcommon.ts';
import { foamScaleFor, hazeFor, warmFrames } from './stills.ts';
import type { PostMode } from './scene.ts';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const quantile = (v: number[], f: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(f * v.length))]!;

export async function frameTime(ctx: Ctx) {
  const { params, out, num } = ctx;
  const W = num('w', 1920), H = num('h', 1080);
  const wanted = num('frames', 400), maxSeconds = num('maxsec', 60), duty = Math.min(1, num('duty', 0.7));
  const tag = params.get('tag') ?? 'scene';
  // split=0 one submission per frame, 1 two (sky and terrain; the rest), 2 three (the post pass alone).
  const split = num('split', 0);
  const post = (params.get('post') ?? undefined) as PostMode | undefined;
  const st = { sunElevation: num('sun', 0.5), sunAzimuth: num('saz', 2.9), exposure: num('exp', 4), chlorophyll: num('chl', 0.2), debug: 0, foamScale: 1, haze: hazeFor(num('vis', 0)) };
  const cam = { azimuth: num('az', 2.5), elevation: num('el', 0), radius: num('r', 20), height: num('hgt', 6), tx: num('tx', -300), tz: num('tz', 0), fov: num('fov', 0.9) };
  const { device, sim, scene, ocean, time, meanResidual } = await loadCachedState(ctx, W, H, 'rgba8unorm', st, { map: false, open: 0 });
  if (post) st.foamScale = foamScaleFor(ocean.wind, meanResidual);
  const textures = { disp: sim.disp, slope: sim.slope, foam: sim.foamTexture };
  const draw = (parts: object) => scene.frameParts(cam, st, ocean, time, textures, parts);

  await warmFrames(draw, post ? { post, postPass: false } : {});
  if (post) {
    await (await draw({ post, scenePass: false, screenPass: false })).submit();
    await sleep(50);
    await hardStop('post warm-up');
  }
  scene.resetHistory();

  const nothing = { sky: false, terrain: false, blit: false, water: false, postPass: false };
  let index = 0;
  const partsOf = (parts: object) => {
    const all = post ? { post, ...parts } : parts;
    if (split === 0) return [all];
    if (split === 1) return [{ ...all, screenPass: false, postPass: false }, { ...all, scenePass: false }];
    return [{ ...all, screenPass: false, postPass: false }, { ...all, scenePass: false, postPass: false }, { ...all, scenePass: false, screenPass: false }];
  };
  const run = async (parts: object, count: number, seconds: number) => {
    const gpu: number[] = [], host: number[] = [];
    const start = performance.now();
    while (gpu.length < count && (performance.now() - start) / 1000 < seconds) {
      let before = 0, after = 0;
      index++;
      for (const part of partsOf(parts)) {
        const t0 = performance.now();
        const frame = await draw({ ...part, index });
        const t1 = performance.now();
        await frame.submit();
        before += t1 - t0;
        after += performance.now() - t1;
      }
      if (post) scene.endFrame(cam, st, ocean);
      host.push(before);
      gpu.push(after);
      await sleep(after * (1 / duty - 1));
    }
    return { gpu, host };
  };

  setPhase('floor');
  const floor = await run(nothing, 60, 5);
  setPhase('frame');
  const full = await run({}, wanted, maxSeconds);
  const total = full.gpu.map((g, i) => g + full.host[i]!);
  const c = await census();
  const ai = (device.native as any).adapterInfo;
  const row = (name: string, v: number[]) => `${name}: median ${quantile(v, 0.5).toFixed(2)} ms, p95 ${quantile(v, 0.95).toFixed(2)} ms, max ${Math.max(...v).toFixed(2)} ms`;
  const lines = [
    `frametime ${tag}: ${W}x${H}, ${full.gpu.length} frames, post ${post ?? 'off'}, ${split + 1} submission(s) per frame (their sum, so ${split + 1} submit floor(s)), adapter ${ai ? `${ai.vendor} / ${ai.architecture}` : 'n/a'}`,
    row('submit to done (GPU, with the submit floor)', full.gpu),
    row('host work before submit', full.host),
    row('host + submit to done', total),
    row('floor: a frame that only clears', floor.gpu),
    `frames above 8 ms ${full.gpu.filter((v) => v > 8).length}, above 10 ms ${full.gpu.filter((v) => v > 10).length}; host + submit above 16.6 ms ${total.filter((v) => v > 16.6).length}`,
    `queue submissions in the frame phase: ${c.phases.frame?.count ?? 0} for ${full.gpu.length} frames`,
  ];
  for (const line of lines) console.log(line);
  console.log(`census: ${JSON.stringify(c)}`);
  await hardStop('end of run');
  out.files = { [`frametime-${tag}.txt`]: btoa(lines.join('\n') + '\n') };
  out.done = true;
}
