// Frame cost of the present renderer alone, from a cached world: one scene draw per frame, no
// simulation step. Each frame is timed around `await submit()`, which has a floor of a few
// milliseconds (REPORT.md section 11.4); the floor is measured with frames that only clear.
import { census, hardStop, setPhase } from './census.ts';
import { loadCachedState } from './cacheworld.ts';
import type { Ctx } from './ptcommon.ts';
import { installTimestamps } from './gputime.ts';
import { exposureFor, foamScaleFor, hazeFor, VISIBILITY_KM, warmFrames } from './stills.ts';
import { frameSubmissions, type PostMode } from './scene.ts';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const quantile = (v: number[], f: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(f * v.length))]!;

export async function frameTime(ctx: Ctx) {
  const { params, out, num } = ctx;
  const W = num('w', 1920), H = num('h', 1080);
  const wanted = num('frames', 400), maxSeconds = num('maxsec', 60), duty = Math.min(1, num('duty', 0.7));
  const tag = params.get('tag') ?? 'scene';
  // One submission for each band of the water; sky and terrain go with the first, the resolve with the last.
  const post = (params.get('post') ?? undefined) as PostMode | undefined;
  const st = { sunElevation: num('sun', 0.5), sunAzimuth: num('saz', 2.9), exposure: num('exp', exposureFor(num('sun', 0.5))), chlorophyll: num('chl', 0.2), sediment: num('sed', 0), surfSediment: num('ssed', 0), debug: 0, foamScale: 1, haze: hazeFor(num('vis', VISIBILITY_KM)) };
  const cam = { azimuth: num('az', 2.5), elevation: num('el', 0), radius: num('r', 20), height: num('hgt', 6), tx: num('tx', -300), tz: num('tz', 0), fov: num('fov', 0.9) };
  const { device, sim, scene, ocean, time, meanResidual } = await loadCachedState(ctx, W, H, 'rgba8unorm', st, { map: false, open: 0 });
  if (post) st.foamScale = foamScaleFor(ocean.wind, meanResidual);
  const textures = { disp: sim.disp, slope: sim.slope, foam: sim.foamTexture };
  const draw = (parts: object) => scene.frameParts(cam, st, ocean, time, textures, parts);

  // wet=1 runs the swash history first, as tools/still.sh does, so that the wet sand is drawn.
  if (num('wet', 0) === 1) {
    setPhase('wet');
    await scene.wetInit(ocean);
    for (let k = 96; k >= 1; k--) await scene.wetStep(ocean, time - (k - 1) * 0.25, 0.25);
    await hardStop('wet');
  }
  const horizon = scene.horizonOf(cam, st, ocean);
  await warmFrames(draw, horizon, post ? { post, postPass: false } : {});
  if (post) {
    await (await draw({ post, scenePass: false, screenPass: false })).submit();
    await sleep(50);
    await hardStop('post warm-up');
  }
  scene.resetHistory();

  const nothing = { sky: false, terrain: false, blit: false, water: false, postPass: false };
  let index = 0;
  const bands = frameSubmissions(horizon);
  const partsOf = (parts: object) => bands.map((band) => ({ ...band, ...(post ? { post } : {}), ...parts }));
  // skips=0,1,2: the frames take these masks in turn, so that a drift of the GPU hits all alike.
  const skips = (params.get('skips') ?? '0').split(',').map(Number);
  // ts=1: GPU time of every render pass from timestamp queries. It maps a buffer after every frame,
  // so the frame times of such a run are not those of a run without it.
  const stamps = num('ts', 0) === 1 ? installTimestamps((device as any).native) : undefined;
  const run = async (parts: object, count: number, seconds: number) => {
    const gpu: number[] = [], host: number[] = [], mask: number[] = [], each: number[][] = bands.map(() => []);
    const passes: number[][] = [];
    const start = performance.now();
    while (gpu.length < count && (performance.now() - start) / 1000 < seconds) {
      let before = 0, after = 0;
      index++;
      st.skip = skips[gpu.length % skips.length]!;
      mask.push(st.skip);
      const stamped: number[] = [];
      for (const [i, part] of partsOf(parts).entries()) {
        stamps?.begin();
        const t0 = performance.now();
        const frame = await draw({ ...part, index });
        const t1 = performance.now();
        await frame.submit();
        before += t1 - t0;
        const spent = performance.now() - t1;
        after += spent;
        each[i]!.push(spent);
        if (spent > 8) console.log(`submission over 8 ms: ${spent.toFixed(1)} ms, frame ${gpu.length}, submission ${i + 1}, host ${(t1 - t0).toFixed(1)} ms`);
        if (stamps) stamped.push(...(await stamps.read()));
      }
      passes.push(stamped);
      if (post) scene.endFrame(cam, st, ocean);
      host.push(before);
      gpu.push(after);
      await sleep(after * (1 / duty - 1));
    }
    return { gpu, host, mask, each, passes };
  };

  setPhase('floor');
  const floor = await run(nothing, 60, 5);
  setPhase('frame');
  const full = await run({}, wanted, maxSeconds);
  const total = full.gpu.map((g, i) => g + full.host[i]!);
  const long = total.flatMap((v, i) => (v > 16.6 ? [`frame ${i}: ${v.toFixed(1)} = host ${full.host[i]!.toFixed(1)} + ${full.each.map((e) => e[i]!.toFixed(1)).join(' + ')}`] : []));
  const c = await census();
  const ai = (device.native as any).adapterInfo;
  const row = (name: string, v: number[]) => `${name}: median ${quantile(v, 0.5).toFixed(2)} ms, p95 ${quantile(v, 0.95).toFixed(2)} ms, max ${Math.max(...v).toFixed(2)} ms`;
  const lines = [
    `frametime ${tag}: ${W}x${H}, ${full.gpu.length} frames, post ${post ?? 'off'}, ${bands.length} submissions per frame (their sum, so ${bands.length} submit floors), adapter ${ai ? `${ai.vendor} / ${ai.architecture}` : 'n/a'}`,
    row('submit to done (GPU, with the submit floor)', full.gpu),
    ...full.each.map((v, i) => row(`submission ${i + 1}`, v)),
    row('host work before submit', full.host),
    row('host + submit to done', total),
    row('floor: a frame that only clears', floor.gpu),
    `frames above 8 ms ${full.gpu.filter((v) => v > 8).length}, above 10 ms ${full.gpu.filter((v) => v > 10).length}; host + submit above 16.6 ms ${total.filter((v) => v > 16.6).length}`,
    `queue submissions in the frame phase: ${c.phases.frame?.count ?? 0} for ${full.gpu.length} frames`,
  ];
  if (skips.length > 1) for (const k of skips) {
    const of = (v: number[]) => v.filter((_, i) => full.mask[i] === k);
    lines.push(row(`skip ${k}, frame`, of(full.gpu)));
  }
  if (stamps) {
    const width = Math.max(...full.passes.map((p) => p.length));
    lines.push(`render passes of a frame: ${width}, in order: scene (sky, terrain), water bands, resolve`);
    for (const k of skips) {
      const of = full.passes.filter((_, i) => full.mask[i] === k);
      const med = Array.from({ length: width }, (_, j) => quantile(of.map((p) => p[j] ?? 0), 0.5));
      const sums = of.map((p) => p.reduce((a, b) => a + b, 0));
      lines.push(`GPU skip ${k}: passes median ${med.map((v) => v.toFixed(2)).join(' ')} ms; sum median ${quantile(sums, 0.5).toFixed(2)}, p95 ${quantile(sums, 0.95).toFixed(2)}, max ${Math.max(...sums).toFixed(2)} ms (${of.length} frames)`);
    }
  }
  lines.push(...long);
  for (const line of lines) console.log(line);
  console.log(`census: ${JSON.stringify(c)}`);
  await hardStop('end of run');
  out.files = { [`frametime-${tag}.txt`]: btoa(lines.join('\n') + '\n') };
  out.done = true;
}
