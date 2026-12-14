// Checks of the three switches of REPORT.md section 31 on a software rasteriser. They check that the
// switches are correct; they give no frame time. part=warp checks the motion vectors against the two
// frames, part=taa scores the temporal resolve against the mean of jittered samples of the same
// instant, part=foam scores the foam edges of one sample against that mean, part=scale scores an
// upscaled run (the page is started with scale=).
import { census, hardStop, setPhase } from './census.ts';
import type { Ctx } from './ptcommon.ts';
import { createScene, frameSubmissions, type CameraState, type SceneState } from './scene.ts';
import { pngOf, viewFromQuery } from './stills.ts';

const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const tone = (r: number, g: number, b: number) => {
  const l = luma(r, g, b) * 0.35;
  return l / (1 + l);
};

function sampleY(frame: Float32Array, W: number, H: number, u: number, v: number) {
  const x = u * W - 0.5, y = v * H - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const at = (xx: number, yy: number) => {
    const i = (Math.min(H - 1, Math.max(0, yy)) * W + Math.min(W - 1, Math.max(0, xx))) * 4;
    return tone(frame[i]!, frame[i + 1]!, frame[i + 2]!);
  };
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}

const median = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]! : NaN);
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);

async function build(ctx: Ctx, W: number, H: number, format?: string) {
  const { params, num } = ctx;
  const { device, sim, scene, terrain } = await ctx.setup(false, W, H, format);
  const ocean = ctx.settingsFromQuery();
  const time = await ctx.warmUp(sim, ocean, num('t', 4), num('dt', 0.5), params.has('beach') ? (t: number) => scene.surfStep(ocean, t, 0.5, { disp: sim.disp, slope: sim.slope }) : undefined);
  const { st } = viewFromQuery(num);
  const cam: CameraState = { azimuth: num('az', 2.5), elevation: num('el', 0.03), radius: num('r', 20), height: num('hgt', 3), tx: num('tx', -900), tz: num('tz', -900), fov: num('fov', 0.9) };
  if (params.has('beach')) {
    await scene.wetInit(ocean);
    const b = await ctx.findBeach(terrain, ocean.windAngle);
    const off = num('off', 150);
    cam.tx = b.at[0] + b.sea[0] * off;
    cam.tz = b.at[1] + b.sea[1] * off;
    cam.azimuth = Math.atan2(b.sea[0], b.sea[1]) + num('az', 3.1416);
  }
  st.foamScale = num('foamscale', 1);
  (st as SceneState).skip = num('skip', 0);
  return { device, sim, scene, terrain, ocean, time, st: st as SceneState, cam };
}

type World = Awaited<ReturnType<typeof build>>;

async function drawFrame(w: World, scene: any, cam: CameraState, at: number, extra: object, partsOf?: (band: object) => object) {
  const horizon = scene.horizonOf(cam, w.st, w.ocean);
  for (const band of frameSubmissions(horizon)) {
    const f = await scene.frameParts(cam, w.st, w.ocean, at, { disp: w.sim.disp, dispPrev: w.sim.dispPrev, slope: w.sim.slope, foam: w.sim.foamTexture }, { ...band, ...extra, ...(partsOf?.(band) ?? {}) });
    await f.submit();
  }
}

export async function taaCheck(ctx: Ctx) {
  const { params, out, num } = ctx;
  const part = params.get('part') ?? 'warp';
  const W = num('w', 320), H = num('h', 180);
  const w = await build(ctx, W, H, part === 'oracle' ? 'rgba32float' : undefined);
  const lines: string[] = [];
  const say = (l: string) => { lines.push(l); console.log(l); };
  const files: Record<string, string> = {};
  const scene = w.scene;
  const [iw, ih] = scene.inner as [number, number];
  setPhase('check');

  if (part === 'warp') {
    const dt = num('step', 0.1), pan = num('pan', 0);
    const base = { post: 'taa' as const, noJitter: true, motion: true, postPass: false };
    scene.resetHistory();
    await drawFrame(w, scene, w.cam, w.time, base);
    const before = new Float32Array(await scene.readFrame());
    scene.endFrame(w.cam, w.st, w.ocean);
    await w.sim.step(w.ocean, w.time + dt, dt);
    const moved = { ...w.cam, azimuth: w.cam.azimuth + pan };
    await drawFrame(w, scene, moved, w.time + dt, base);
    const after = new Float32Array(await scene.readFrame());
    const full = new Float32Array(await scene.readMotion());
    await drawFrame(w, scene, moved, w.time + dt, { ...base, cameraOnly: true });
    const cameraOnly = new Float32Array(await scene.readMotion());
    const horizonRow = Math.floor(((1 - scene.horizonOf(moved, w.st, w.ocean)) / 2) * ih) + 4;
    const score = (motion: Float32Array | null) => {
      const errors: number[] = [], flagged: number[] = [];
      for (let y = horizonRow; y < ih; y++) for (let x = 0; x < iw; x++) {
        const i = (y * iw + x) * 4;
        const mx = motion ? motion[i]! : 0, my = motion ? motion[i + 1]! : 0;
        if (motion && motion[i + 2]! < 0.5) continue;
        const u = (x + 0.5) / iw, v = (y + 0.5) / ih;
        if (u + mx < 0 || u + mx > 1 || v + my < 0 || v + my > 1) continue;
        errors.push(Math.abs(tone(after[i]!, after[i + 1]!, after[i + 2]!) - sampleY(before, iw, ih, u + mx, v + my)) * 255);
        flagged.push(Math.hypot(mx * iw, my * ih));
      }
      return { n: errors.length, mean: mean(errors), median: median(errors), speed: mean(flagged), p95: [...flagged].sort((a, b) => a - b)[Math.floor(flagged.length * 0.95)] ?? 0 };
    };
    const show = (name: string, r: ReturnType<typeof score>) => say(`warp ${name}: pixels ${r.n}, error of the warped earlier frame, mean ${r.mean.toFixed(3)} median ${r.median.toFixed(3)} (0..255 of the tone mapped luma); mean motion ${r.speed.toFixed(2)} px, p95 ${r.p95.toFixed(2)} px`);
    say(`warp: ${iw}x${ih}, sea step ${dt} s, pan ${pan} rad`);
    show('no motion (the same pixel)', score(null));
    show('camera only', score(cameraOnly));
    show('water motion (sea and camera)', score(full));
  }

  if (part === 'oracle') {
    // The motion of the water against a CPU run of its definition: the label and the displacement of
    // a pixel are read from the water shader (debug 40, 41), the two displacement textures are
    // sampled on the CPU, and the label is projected with the two cameras.
    const dt = num('step', 0.1), pan = num('pan', 0.01);
    (w.st as { fadeOff?: number }).fadeOff = 1;
    (w.st as { skip?: number }).skip = 256;
    const base = { post: 'taa' as const, noJitter: true, motion: true, postPass: false };
    scene.resetHistory();
    const before = scene.view(w.cam, w.st, w.ocean, w.time, 0);
    await drawFrame(w, scene, w.cam, w.time, base);
    scene.endFrame(w.cam, w.st, w.ocean);
    await w.sim.step(w.ocean, w.time + dt, dt);
    const moved = { ...w.cam, azimuth: w.cam.azimuth + pan };
    const now = scene.view(moved, w.st, w.ocean, w.time + dt, 0);
    await drawFrame(w, scene, moved, w.time + dt, base);
    const motion = new Float32Array(await scene.readMotion());
    const layers = async (texture: unknown) => {
      const native = (w.device as any).native;
      const bytes = 256 * 256 * 3 * 8;
      const buffer = native.createBuffer({ size: bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const encoder = native.createCommandEncoder();
      encoder.copyTextureToBuffer({ texture: (texture as any).texture }, { buffer, bytesPerRow: 256 * 8, rowsPerImage: 256 }, [256, 256, 3]);
      native.queue.submit([encoder.finish()]);
      await buffer.mapAsync(GPUMapMode.READ);
      const halves = new (globalThis as any).Float16Array(buffer.getMappedRange().slice(0));
      buffer.unmap();
      return Float32Array.from(halves as ArrayLike<number>);
    };
    const D = [await layers(w.sim.disp), await layers(w.sim.dispPrev)];
    const probe = async (debug: number) => {
      const f = await scene.frameParts(moved, { ...w.st, debug } as SceneState, w.ocean, w.time + dt, { disp: w.sim.disp, dispPrev: w.sim.dispPrev, slope: w.sim.slope, foam: w.sim.foamTexture }, {});
      await f.submit();
      return new Float32Array(await scene.readColorFloats());
    };
    const labels = await probe(41), worlds = await probe(40);
    if (params.has('trace')) say(`lengths ${D[0]!.length} ${D[1]!.length} ${labels.length}`);
    const N = 256, lengths = [397, 97, 17];
    const displacement = (textures: Float32Array, gx: number, gz: number) => {
      const d = [0, 0, 0];
      for (let c = 0; c < 3; c++) {
        const x = (gx / lengths[c]!) * N - 0.5, y = (gz / lengths[c]!) * N - 0.5;
        const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
        const at = (xx: number, yy: number, k: number) => textures[((c * N + (((yy % N) + N) % N)) * N + (((xx % N) + N) % N)) * 4 + k]!;
        for (let k = 0; k < 3; k++) d[k]! += (at(x0, y0, k) * (1 - fx) + at(x0 + 1, y0, k) * fx) * (1 - fy) + (at(x0, y0 + 1, k) * (1 - fx) + at(x0 + 1, y0 + 1, k) * fx) * fy;
      }
      return d;
    };
    const project = (m: number[], p: number[]) => {
      const c = [0, 1, 2, 3].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!);
      return [c[0]! / c[3]!, c[1]! / c[3]!, c[3]!];
    };
    const horizonRow = Math.floor(((1 - scene.horizonOf(moved, w.st, w.ocean)) / 2) * ih) + 4;
    const errors: number[] = [], sizes: number[] = [];
    for (let y = horizonRow; y < ih; y += 3) for (let x = 0; x < iw; x += 3) {
      const i = (y * iw + x) * 4;
      if (motion[i + 2]! < 0.5 || labels[i + 3]! <= 0) continue;
      const g = [labels[i]!, labels[i + 1]!], a = labels[i + 2]!, world = [worlds[i]!, worlds[i + 1]!, worlds[i + 2]!];
      if (errors.length === 0 && params.has('trace')) say(`trace pixel ${x},${y}: motion ${motion[i]},${motion[i + 1]} label ${g} amplitude ${a} world ${world} dispNow ${D[0]!.slice(0, 4)} nan ${D[0]!.some(Number.isNaN)}`);
      const dn = displacement(D[0]!, g[0]!, g[1]!), dp = displacement(D[1]!, g[0]!, g[1]!);
      const rest = [world[0]! - dn[0]! * a, world[1]! - dn[1]! * a, world[2]! - dn[2]! * a];
      const p1 = project(now.viewProj0, world);
      const p0 = project(before.viewProj, [rest[0]! + dp[0]! * a, rest[1]! + dp[1]! * a, rest[2]! + dp[2]! * a]);
      const ex = (p0[0]! - p1[0]!) * 0.5, ey = (p0[1]! - p1[1]!) * -0.5;
      if (errors.length === 0 && params.has('trace')) say(`trace2 dn ${dn} dp ${dp} p1 ${p1} p0 ${p0} rest ${rest} vp ${now.viewProj0?.slice(0, 4)} ${before.viewProj?.slice(0, 4)}`);
      errors.push(Math.hypot((ex - motion[i]!) * iw, (ey - motion[i + 1]!) * ih));
      sizes.push(Math.hypot(ex * iw, ey * ih));
    }
    errors.sort((p, q) => p - q);
    say(`oracle: ${iw}x${ih}, sea step ${dt} s, pan ${pan} rad, ${errors.length} pixels: motion of the shader against the CPU run, difference in pixels: mean ${mean(errors).toFixed(4)}, median ${median(errors).toFixed(4)}, p99 ${errors[Math.floor(errors.length * 0.99)]?.toFixed(4)}, max ${errors[errors.length - 1]?.toFixed(4)}; motion itself: mean ${mean(sizes).toFixed(3)} px`);
  }

  if (part === 'taa') {
    const frames = num('frames', 12), warm = num('warm', 20), truthN = num('truth', 12);
    const dt = num('step', 1 / 60), pan = num('pan', 0), frozen = num('frozen', 0) === 1;
    const motion = num('mvon', params.get('mv') === '1' ? 1 : 0) === 1;
    const near = params.has('near') ? num('near', 0.5) : undefined;
    const truthScene = await createScene(w.device, null, W, H, 'rgba8unorm', w.terrain.texture, undefined, { scale: 1 });
    const horizonRow = Math.floor(((1 - scene.horizonOf(w.cam, w.st, w.ocean)) / 2) * H) + 4;
    const total = warm + frames;
    let index = 0, previousY: Float32Array | undefined, beforePreviousY: Float32Array | undefined;
    const errors: number[] = [], second: number[] = [], truthSecond: number[] = [];
    let truthBefore: Float32Array | undefined, truthPrevious: Float32Array | undefined;
    let lastShown: Uint8Array | undefined, lastTruth: Uint8Array | undefined;
    const lumaOf = (px: Uint8Array) => {
      const y = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) y[i] = luma(px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!);
      return y;
    };
    scene.resetHistory();
    let at = w.time;
    for (let k = 0; k < total; k++) {
      const cam = { ...w.cam, azimuth: w.cam.azimuth + pan * k };
      if (!frozen) {
        setPhase('sim');
        at = w.time + (k + 1) * dt;
        await w.sim.step(w.ocean, at, dt);
        setPhase('check');
      }
      await drawFrame(w, scene, cam, at, { post: 'taa', index, motion, near, blend: params.has('blend') ? num('blend', 0.1) : undefined, filter: params.has('filter') ? num('filter', 2.29) : undefined });
      scene.endFrame(cam, w.st, w.ocean);
      index++;
      if (k < warm) continue;
      const shown = (await scene.read()) as Uint8Array;
      truthScene.resetHistory();
      for (let i = 0; i < truthN; i++) {
        await drawFrame(w, truthScene, cam, at, { post: 'accum', index: i });
        truthScene.endFrame(cam, w.st, w.ocean);
      }
      const truth = (await truthScene.read()) as Uint8Array;
      let sum = 0, n = 0;
      for (let y = horizonRow; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        sum += Math.abs(luma(shown[i]!, shown[i + 1]!, shown[i + 2]!) - luma(truth[i]!, truth[i + 1]!, truth[i + 2]!));
        n++;
      }
      errors.push(sum / n);
      const y = lumaOf(shown), ty = lumaOf(truth);
      if (previousY && beforePreviousY && truthPrevious && truthBefore) {
        let a = 0, b = 0;
        for (let p = horizonRow * W; p < W * H; p++) { a += Math.abs(y[p]! - 2 * previousY[p]! + beforePreviousY[p]!); b += Math.abs(ty[p]! - 2 * truthPrevious[p]! + truthBefore[p]!); }
        second.push(a / (W * H - horizonRow * W));
        truthSecond.push(b / (W * H - horizonRow * W));
      }
      beforePreviousY = previousY; previousY = y;
      truthBefore = truthPrevious; truthPrevious = ty;
      lastShown = shown; lastTruth = truth;
    }
    say(`taa ${params.get('tag') ?? ''}: ${W}x${H} internal ${iw}x${ih}, mv ${motion}, near ${near ?? 'default'}, pan ${pan}, sea ${frozen ? 'frozen' : `running at ${dt.toFixed(4)} s`}, ${frames} frames after ${warm}: error against ${truthN} samples of the same instant, mean ${mean(errors).toFixed(3)} (0..255 luma); second difference of the displayed luma ${mean(second).toFixed(3)}, of the reference ${mean(truthSecond).toFixed(3)}`);
    if (lastShown) files[`raw/tc-${params.get('tag') ?? 'taa'}-shown.png`] = pngOf(lastShown, W, H);
    if (lastTruth) files[`raw/tc-${params.get('tag') ?? 'taa'}-truth.png`] = pngOf(lastTruth, W, H);
  }

  if (part === 'foam') {
    const samples = num('truth', 24);
    const strengths = (params.get('aa') ?? '0,1').split(',').map(Number);
    const truthScene = await createScene(w.device, null, W, H, 'rgba8unorm', w.terrain.texture, undefined, { scale: 1 });
    await truthScene.wetInit(w.ocean);
    const read = async (s: any) => (await s.read()) as Uint8Array;
    const still = async (foamAa: number, debug = 0) => {
      const st = { ...w.st, debug } as SceneState;
      const f = await scene.frameParts(w.cam, st, w.ocean, w.time, { disp: w.sim.disp, dispPrev: w.sim.dispPrev, slope: w.sim.slope, foam: w.sim.foamTexture }, { foamAa });
      await f.submit();
      return read(scene);
    };
    const mean32 = async (foamAa: number) => {
      truthScene.resetHistory();
      for (let i = 0; i < samples; i++) {
        await drawFrame(w, truthScene, w.cam, w.time, { post: 'accum', index: i, foamAa });
        truthScene.endFrame(w.cam, w.st, w.ocean);
      }
      return read(truthScene);
    };
    const cover = await still(0, 30);
    const mask: number[] = [];
    for (let i = 0; i < W * H; i++) if (cover[i * 4]! > 5) mask.push(i);
    say(`foam: ${W}x${H}, foam pixels ${mask.length} of ${W * H}, ${samples} samples for the mean`);
    const coverSamples = async (foamAa: number) => {
      const sum = new Float64Array(W * H);
      let single = new Float64Array(0);
      for (let k = 0; k < samples; k++) {
        const f = await scene.frameParts(w.cam, { ...w.st, debug: 30 } as SceneState, w.ocean, w.time, { disp: w.sim.disp, dispPrev: w.sim.dispPrev, slope: w.sim.slope, foam: w.sim.foamTexture }, { foamAa, sample: k });
        await f.submit();
        const px = (await read(scene)) as Uint8Array;
        const c = new Float64Array(W * H);
        for (let i = 0; i < W * H; i++) { c[i] = px[i * 4]! / 255; sum[i]! += c[i]!; }
        if (k === 0) single = c;
      }
      let error = 0, n = 0, mean = 0;
      const errors = new Float64Array(samples);
      for (let i = 0; i < W * H; i++) {
        const m = sum[i]! / samples;
        if (m > 0.02 || single[i]! > 0.02) { error += Math.abs(single[i]! - m); n++; mean += m; }
      }
      return { error: error / Math.max(1, n), n, mean: mean / Math.max(1, n), errors };
    };
    for (const aa of strengths) {
      const r = await coverSamples(aa);
      say(`foam cover aa ${aa}: pixels with foam ${r.n}; error of one jittered sample of the foam cover against the mean of ${samples} samples ${r.error.toFixed(4)} (0..1); mean cover there ${r.mean.toFixed(4)}`);
    }
    let first: Uint8Array | undefined, firstCover: Uint8Array | undefined;
    for (const aa of strengths) {
      const one = await still(aa);
      const many = await mean32(aa);
      const coverAt = await still(aa, 30);
      let error = 0, shift = 0, covered = 0;
      for (const i of mask) {
        for (let c = 0; c < 3; c++) error += Math.abs(one[i * 4 + c]! - many[i * 4 + c]!) / 3;
        if (first) for (let c = 0; c < 3; c++) shift += Math.abs(many[i * 4 + c]! - first[i * 4 + c]!) / 3;
      }
      for (let i = 0; i < W * H; i++) covered += coverAt[i * 4]! / 255;
      say(`foam aa ${aa}: error of one sample against its own mean, on the foam pixels ${(error / mask.length).toFixed(3)}; the mean of this setting against the mean of the first ${first ? (shift / mask.length).toFixed(3) : '-'}; summed cover ${covered.toFixed(1)}${firstCover ? ` (first ${(firstCover.reduce((s, v, i) => s + (i % 4 === 0 ? v / 255 : 0), 0)).toFixed(1)})` : ''}`);
      files[`raw/tc-foam-${aa}-one.png`] = pngOf(one, W, H);
      files[`raw/tc-foam-${aa}-mean.png`] = pngOf(many, W, H);
      first ??= many;
      firstCover ??= coverAt;
    }
  }

  say(`census: ${JSON.stringify(await census())}`);
  await hardStop('end of check');
  out.files = { [`taacheck-${part}.txt`]: btoa(lines.join('\n') + '\n'), ...files };
  out.done = true;
}
