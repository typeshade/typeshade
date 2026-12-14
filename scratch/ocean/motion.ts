// The foam over time (REPORT.md section 26): the sea runs on from the cached state in steps of
// 1/60 s with a camera that does not move. Each step draws the displayed frame (temporal AA) and
// debug view 36 (foam opacity and water label), and reads one crop of both.
// Flicker is measured on the displayed frames. Change and slide of the pattern are measured in the
// frame of the water: each pixel is compared with the place of the previous frame that held the
// same water label.
import { census, hardStop, setPhase } from './census.ts';
import { loadCachedState } from './cacheworld.ts';
import type { Ctx } from './ptcommon.ts';
import { frameSubmissions } from './scene.ts';
import { foamScaleFor, pngOf, viewFromQuery, warmFrames } from './stills.ts';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const LAG = 12;
const TILE = 32;
const SHOT_W = 320, SHOT_H = 200;
// A label that moves this far in one frame is the reset of surf.shift, not the water (section 28).
const JUMP_METRES = 1;
const STRIP = 6;

export async function motion(ctx: Ctx) {
  const { params, out, num } = ctx;
  const W = 1920, H = 1080;
  const tag = params.get('tag') ?? 'motion';
  const frames = num('frames', 120), dt = 1 / 60;
  const [cx, cy, cw, ch] = (params.get('crop') ?? '480,270,960,540').split(',').map(Number) as [number, number, number, number];
  const { st, cam } = viewFromQuery(num);
  const { device, sim, scene, ocean, time, meanResidual } = await loadCachedState(ctx, W, H, 'rgba32float', st, { map: false, open: 0 });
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
  scene.resetHistory();

  const gpu = (device as any).native;
  const readBuffer = gpu.createBuffer({ size: cw * ch * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const readCrop = async () => {
    const encoder = gpu.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture: scene.colorTexture().texture, origin: [cx, cy] }, { buffer: readBuffer, bytesPerRow: cw * 16 }, [cw, ch]);
    gpu.queue.submit([encoder.finish()]);
    await readBuffer.mapAsync(GPUMapMode.READ);
    const data = new Float32Array(readBuffer.getMappedRange().slice(0));
    readBuffer.unmap();
    return data;
  };

  let index = 0, burst = performance.now();
  const frame = async (at: number, debug: number) => {
    st.debug = debug;
    const parts = frameSubmissions(horizon).map((band) => (debug ? band : { ...band, post: 'taa' as const, index }));
    let busy = 0;
    for (const part of parts) {
      const f = await draw(part, at);
      const t0 = performance.now();
      await f.submit();
      busy += performance.now() - t0;
    }
    if (!debug) {
      scene.endFrame(cam, st, ocean);
      index++;
    }
    await sleep(busy * 0.45);
    await hardStop('motion');
    if (performance.now() - burst > 2000) {
      await sleep(850);
      burst = performance.now();
    }
  };

  setPhase('motion');
  for (let i = 0; i < 24; i++) await frame(time, 0);
  await sim.bake(ocean);

  const history: Float32Array[] = [];
  const lumas: Float32Array[] = [];
  const acc = new Map<string, { sum: number; n: number }>();
  const add = (key: string, value: number, n = 1) => {
    const a = acc.get(key) ?? { sum: 0, n: 0 };
    a.sum += value;
    a.n += n;
    acc.set(key, a);
  };
  const slides: Record<string, number[]> = {};
  const shots: Uint8ClampedArray[] = [], close: Uint8ClampedArray[] = [];
  let window: [number, number] | undefined;
  const strip: { shown: Uint8ClampedArray; change: Uint8ClampedArray; jumps: number }[] = [];

  for (let k = 0; k < frames; k++) {
    const at = time + (k + 1) * dt;
    setPhase('sim');
    await sim.step(ocean, at, dt);
    setPhase('motion');
    await frame(at, 0);
    const shown = await readCrop();
    await frame(at, 36);
    const now = await readCrop();

    window ??= busiest(now, cw, ch);
    if (k % 24 === 0 || k === frames - 1) shots.push(cut(shown, cw, window[0], window[1], SHOT_W, SHOT_H));
    if (k >= 60 && k < 66) close.push(cut(shown, cw, window[0] + SHOT_W / 4, window[1] + SHOT_H / 4, SHOT_W / 2, SHOT_H / 2));

    const luma = new Float32Array(cw * ch);
    for (let i = 0; i < cw * ch; i++) luma[i] = 255 * (0.2126 * shown[i * 4]! + 0.7152 * shown[i * 4 + 1]! + 0.0722 * shown[i * 4 + 2]!);
    lumas.push(luma);
    if (lumas.length > 3) lumas.shift();
    if (lumas.length === 3) {
      const [a, b, c] = lumas as [Float32Array, Float32Array, Float32Array];
      const mid = history[history.length - 1]!;
      for (let i = 0; i < cw * ch; i++) {
        if (mid[i * 4 + 3]! < 9) continue;
        const first = Math.abs(c[i]! - b[i]!), second = Math.abs(c[i]! - 2 * b[i]! + a[i]!);
        add('shown first difference', first);
        add('shown second difference', second);
        add('shown second difference above 12', second > 12 ? 1 : 0);
      }
    }

    const last = history[history.length - 1];
    if (last) {
      const change = new Float32Array(cw * ch * 4);
      const [wx, wy] = window!;
      let inWindow = 0;
      for (let i = 0; i < cw * ch; i++) {
        const o = i * 4;
        if (last[o + 3]! < 9 || now[o + 3]! < 9) continue;
        const jumped = Math.hypot(now[o + 1]! - last[o + 1]!, now[o + 2]! - last[o + 2]!) > JUMP_METRES;
        const where = jumped ? 'at a label jump' : 'in surf foam without a jump';
        const d = Math.abs(now[o]! - last[o]!);
        add(`${where}: opacity change in 1 frame`, d);
        add(`${where}: opacity change above 0.15`, d > 0.15 ? 1 : 0);
        add(`${where}: displayed luma change in 1 frame`, Math.abs(luma[i]! - lumas[lumas.length - 2]![i]!));
        change[o] = change[o + 1] = change[o + 2] = 4 * d;
        const x = i % cw, y = Math.floor(i / cw);
        if (jumped && x >= wx && x < wx + SHOT_W && y >= wy && y < wy + SHOT_H) inWindow++;
      }
      strip.push({ shown: cut(shown, cw, wx, wy, SHOT_W, SHOT_H), change: cut(change, cw, wx, wy, SHOT_W, SHOT_H), jumps: inWindow });
    }

    history.push(now);
    if (history.length > LAG + 1) history.shift();
    if (history.length > 1) compare(history[history.length - 2]!, now, cw, ch, 'lag 1', add, slides);
    if (history.length > LAG && k % 4 === 0) compare(history[0]!, now, cw, ch, `lag ${LAG}`, add, slides);
    if (k % 20 === 0) console.log(`motion ${tag}: frame ${k}`);
  }

  const lines = [`motion ${tag}: ${frames} frames of ${dt.toFixed(4)} s, crop ${cx},${cy},${cw},${ch}, window ${window![0]},${window![1]} of the crop`];
  for (const [key, a] of acc) lines.push(`${key}: ${(a.sum / a.n).toFixed(4)} (${a.n})`);
  for (const [key, v] of Object.entries(slides)) {
    const s = [...v].sort((a, b) => a - b);
    lines.push(`${key}: median ${s[Math.floor(0.5 * s.length)]!.toFixed(3)}, p90 ${s[Math.floor(0.9 * s.length)]!.toFixed(3)} (${s.length} tiles)`);
  }
  for (const line of lines) console.log(line);
  console.log(`census: ${JSON.stringify(await census())}`);
  console.log(`sim: ${JSON.stringify(sim.stepStats())}`);
  await hardStop('end of run');
  out.files = { [`motion-${tag}.txt`]: btoa(lines.join('\n') + '\n'), [`motion-${tag}.png`]: sheet(shots, close), [`jump-${tag}.png`]: jumpStrip(strip) };
  out.done = true;
}

type Add = (key: string, value: number, n?: number) => void;

// The change of the foam opacity at one water label between two frames, and the shift of the pattern
// that would explain it best (Lucas and Kanade 1981, one step per tile; from memory).
function compare(prev: Float32Array, cur: Float32Array, w: number, h: number, name: string, add: Add, slides: Record<string, number[]>) {
  const sample = (img: Float32Array, x: number, y: number, c: number) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const at = (a: number, b: number) => img[(b * w + a) * 4 + c]!;
    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
  };
  const water = (img: Float32Array, x: number, y: number) => img[(y * w + x) * 4 + 3]! > 4;
  for (let ty = 1; ty + TILE < h - 1; ty += TILE) for (let tx = 1; tx + TILE < w - 1; tx += TILE) {
    let gxx = 0, gxy = 0, gyy = 0, gxr = 0, gyr = 0, n = 0, surf = 0;
    let lx0 = 0, lx1 = 0, ly0 = 0, ly1 = 0;
    for (let y = ty; y < ty + TILE; y++) for (let x = tx; x < tx + TILE; x++) {
      const o = (y * w + x) * 4;
      if (cur[o + 3]! < 9 || !water(prev, x, y) || !water(prev, x - 1, y) || !water(prev, x + 1, y) || !water(prev, x, y - 1) || !water(prev, x, y + 1)) continue;
      const ax = (prev[o + 4 + 1]! - prev[o - 4 + 1]!) / 2, az = (prev[o + 4 + 2]! - prev[o - 4 + 2]!) / 2;
      const bx = (prev[o + w * 4 + 1]! - prev[o - w * 4 + 1]!) / 2, bz = (prev[o + w * 4 + 2]! - prev[o - w * 4 + 2]!) / 2;
      const det = ax * bz - bx * az;
      if (Math.abs(det) < 1e-12) continue;
      let px = x, py = y, ex = 0, ez = 0, inside = true;
      for (let step = 0; step < 5 && inside; step++) {
        ex = cur[o + 1]! - sample(prev, px, py, 1);
        ez = cur[o + 2]! - sample(prev, px, py, 2);
        px += (ex * bz - bx * ez) / det;
        py += (ax * ez - ex * az) / det;
        inside = px >= 0 && py >= 0 && px < w - 1 && py < h - 1 && Math.abs(px - x) < 128 && Math.abs(py - y) < 128;
      }
      add(`${name} matched share`, 0);
      if (!inside) continue;
      const left = Math.floor(px), top = Math.floor(py);
      if (!water(prev, left, top) || !water(prev, left + 1, top) || !water(prev, left, top + 1) || !water(prev, left + 1, top + 1)) continue;
      const miss = Math.hypot(cur[o + 1]! - sample(prev, px, py, 1), cur[o + 2]! - sample(prev, px, py, 2));
      if (miss > 0.5 * Math.max(Math.hypot(ax, az), Math.hypot(bx, bz))) continue;
      add(`${name} matched share`, 1, 0);
      add(`${name} moved on the screen, px`, Math.hypot(px - x, py - y));
      const r = cur[o]! - sample(prev, px, py, 0);
      // A match on a pixel centre needs no resampling, so a sharp pattern adds no error of its own.
      if (Math.abs(px - Math.round(px)) < 0.1 && Math.abs(py - Math.round(py)) < 0.1) {
        add(`${name} change at one label, on a pixel centre`, Math.abs(r));
        add(`${name} change at one label, on a pixel centre, above 0.15`, Math.abs(r) > 0.15 ? 1 : 0);
      }
      const gx = (cur[o + 4]! - cur[o - 4]!) / 2, gy = (cur[o + w * 4]! - cur[o - w * 4]!) / 2;
      add(`${name} opacity`, cur[o]!);
      add(`${name} gradient`, Math.hypot(gx, gy));
      add(`${name} change at one label`, Math.abs(r));
      add(`${name} change at one label above 0.15`, Math.abs(r) > 0.15 ? 1 : 0);
      add(`${name} change at one screen pixel`, Math.abs(cur[o]! - prev[o]!));
      gxx += gx * gx;
      gxy += gx * gy;
      gyy += gy * gy;
      gxr += gx * r;
      gyr += gy * r;
      lx0 += ax;
      lx1 += az;
      ly0 += bx;
      ly1 += bz;
      surf += cur[o + 3]! - 10;
      n++;
    }
    const det = gxx * gyy - gxy * gxy;
    const trace = gxx + gyy;
    const weakest = trace / 2 - Math.sqrt(Math.max((trace * trace) / 4 - det, 0));
    if (n < (TILE * TILE) / 4 || weakest < 0.001 * n) continue;
    const u = -(gyy * gxr - gxy * gyr) / det, v = -(gxx * gyr - gxy * gxr) / det;
    const mm = 1000 * Math.hypot((u * lx0 + v * ly0) / n, (u * lx1 + v * ly1) / n);
    const zone = surf / n > 0.01 ? 'surf' : 'open';
    (slides[`${name} slide, ${zone}, px`] ??= []).push(Math.hypot(u, v));
    (slides[`${name} slide, ${zone}, mm`] ??= []).push(mm);
  }
}

function busiest(img: Float32Array, w: number, h: number): [number, number] {
  let best: [number, number] = [0, 0], most = -1;
  for (let y = 0; y + SHOT_H <= h; y += 20) for (let x = 0; x + SHOT_W <= w; x += 32) {
    let sum = 0;
    for (let j = y; j < y + SHOT_H; j += 4) for (let i = x; i < x + SHOT_W; i += 4) if (img[(j * w + i) * 4 + 3]! > 9) sum += img[(j * w + i) * 4]!;
    if (sum > most) {
      most = sum;
      best = [x, y];
    }
  }
  return best;
}

function cut(img: Float32Array, w: number, x: number, y: number, cw: number, ch: number) {
  const px = new Uint8ClampedArray(cw * ch * 4);
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    const from = ((y + j) * w + x + i) * 4, to = (j * cw + i) * 4;
    for (let c = 0; c < 3; c++) px[to + c] = 255 * img[from + c]!;
    px[to + 3] = 255;
  }
  return px;
}

// Two rows of three: frames 0, 24, 48, 72, 96 and the last. Below them, frames 60 to 65, which follow
// each other, from the middle of the same window.
function sheet(shots: Uint8ClampedArray[], close: Uint8ClampedArray[]) {
  const W = 3 * SHOT_W, H = 2 * SHOT_H + (close.length ? SHOT_H / 2 : 0);
  const px = new Uint8ClampedArray(W * H * 4);
  const put = (tile: Uint8ClampedArray, tw: number, th: number, x: number, y: number) => {
    for (let j = 0; j < th; j++) px.set(tile.subarray(j * tw * 4, (j + 1) * tw * 4), ((y + j) * W + x) * 4);
  };
  shots.slice(0, 6).forEach((s, i) => put(s, SHOT_W, SHOT_H, (i % 3) * SHOT_W, Math.floor(i / 3) * SHOT_H));
  close.forEach((s, i) => put(s, SHOT_W / 2, SHOT_H / 2, i * (SHOT_W / 2), 2 * SHOT_H));
  return pngOf(px, W, H);
}

// Six frames that follow each other, around the frame with the most label jumps in the window:
// the displayed frame above, and four times the change of the foam opacity at each pixel below.
function jumpStrip(strip: { shown: Uint8ClampedArray; change: Uint8ClampedArray; jumps: number }[]) {
  const most = strip.reduce((best, s, i) => (s.jumps > strip[best]!.jumps ? i : best), 0);
  const first = Math.max(0, Math.min(most - STRIP / 2, strip.length - STRIP));
  const W = STRIP * SHOT_W, H = 2 * SHOT_H;
  const px = new Uint8ClampedArray(W * H * 4);
  strip.slice(first, first + STRIP).forEach((s, i) => {
    [s.shown, s.change].forEach((tile, row) => {
      for (let j = 0; j < SHOT_H; j++) px.set(tile.subarray(j * SHOT_W * 4, (j + 1) * SHOT_W * 4), ((row * SHOT_H + j) * W + i * SHOT_W) * 4);
    });
  });
  console.log(`motion strip: frames ${first + 1} to ${first + STRIP}, ${strip[most]!.jumps} label jumps in the window at frame ${most + 1}`);
  return pngOf(px, W, H);
}
