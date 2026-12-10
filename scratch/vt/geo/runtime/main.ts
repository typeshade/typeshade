import { MeshoptDecoder } from 'meshoptimizer/meshopt_decoder.module.js';
import { type Pose, type Vec3, makeFrame, pathPose } from './camera';
import { selectCut, type Cut } from './cut';
import { parseFirstBlock, type Tile } from './format';
import { ChunkLoader, type ChunkWant } from './loader';
import { TilePool } from './pool';
import { Renderer } from './render';
import { runStills } from './stills';

const params = new URLSearchParams(location.search);
const num = (k: string, d: number) => Number(params.get(k) ?? d);
export const config = {
  mode: params.get('mode') ?? 'run',
  thr: num('thr', 2),
  slots: num('slots', 256),
  inflight: num('inflight', 6),
  horizon: num('horizon', 600),
  prefetch: num('prefetch', 1),
  duration: num('duration', 30) * 1000,
  data: params.get('data') ?? '/data',
  uploadsPerFrame: num('uploads', 6),
  thrs: (params.get('thrs') ?? '1,2,4').split(',').map(Number),
};
const W = 640;
const H = 360;
const t0 = performance.now();
const now = () => performance.now() - t0;

const percentile = (values: number[], p: number) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))];
};

async function boot() {
  await MeshoptDecoder.ready;
  const adapter = await navigator.gpu.requestAdapter();
  const device = await adapter!.requestDevice();
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  canvas.width = W;
  canvas.height = H;
  const context = canvas.getContext('webgpu')!;
  const format: GPUTextureFormat = 'rgba8unorm';
  context.configure({ device, format, alphaMode: 'opaque', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const tInit = now();
  const first = await fetch(`${config.data}/c0.bin`, { cache: 'no-store' });
  const firstBytes = new Uint8Array(await first.arrayBuffer());
  const tFirstBlock = now();
  const set = parseFirstBlock(firstBytes.buffer.slice(firstBytes.byteOffset, firstBytes.byteOffset + firstBytes.byteLength));
  const slots = config.mode === 'stills' ? set.tiles.length : config.slots;
  const pool = new TilePool(device, set, slots);
  const renderer = new Renderer(device, format, W, H, { min: set.boundsMin, step: set.boundsStep });
  renderer.bind(pool.vertexBuffer, pool.indexBuffer);
  const loader = new ChunkLoader(config.data, config.inflight, now);
  loader.seed(0, firstBytes);
  loader.bytesFetched = firstBytes.length;
  loader.requests = 1;
  return { device, context, set, pool, renderer, loader, t: { tInit, tFirstBlock } };
}

type Boot = Awaited<ReturnType<typeof boot>>;

async function runPath(b: Boot) {
  const { device, context, set, pool, renderer, loader } = b;
  const root = set.root;
  const protectedTiles = new Set<number>(set.tiles.filter((t) => t.level <= 1).map((t) => t.index));
  const focus: Vec3 = [(root.lo[0] + root.hi[0]) / 2, (root.lo[1] + root.hi[1]) / 2 - 0.3, (root.lo[2] + root.hi[2]) / 2];
  pool.upload(root, loader.chunks, 0, protectedTiles);
  const clocks = new Map<number, number>();
  const everDrawn = new Set<number>();
  const waits: number[] = [];
  const frames: { t: number; fallback: boolean; tris: number; draws: number; ms: number }[] = [];
  let firstFrame: { ms: number; bytes: number } | null = null;
  let prevPose: { eye: Vec3; target: Vec3; t: number } | null = null;
  let frameNo = 0;
  const startPath = now();
  const levelHist = new Array(set.levelCount).fill(0);
  let visibleDrawn = 0;

  const needFrom = (cut: Cut, cls: number, out: ChunkWant[], uploads: { tile: Tile; cls: number; distance: number }[]) => {
    for (const m of cut.missing) {
      if (pool.resident(m.tile)) continue;
      uploads.push({ tile: m.tile, cls, distance: m.distance });
      if (!loader.chunks.has(m.tile.chunk)) out.push({ chunk: m.tile.chunk, cls, level: m.tile.level, distance: m.distance });
    }
  };

  loader.onChunk = () => {};
  for (;;) {
    const tNow = now();
    const u = Math.min(1, (tNow - startPath) / config.duration);
    const pose: Pose = frameNo === 0 ? pathPose(0, focus) : pathPose(u, focus);
    const frame = makeFrame(pose, W, H);
    let predicted = frame;
    if (prevPose && config.prefetch) {
      const dt = Math.max(1, tNow - prevPose.t);
      const k = config.horizon / dt;
      const ahead = (a: Vec3, p: Vec3): Vec3 => [a[0] + (a[0] - p[0]) * k, a[1] + (a[1] - p[1]) * k, a[2] + (a[2] - p[2]) * k];
      predicted = makeFrame({ eye: ahead(pose.eye, prevPose.eye), target: ahead(pose.target, prevPose.target) }, W, H);
    }
    prevPose = { eye: pose.eye, target: pose.target, t: tNow };

    const cut = selectCut(root, frame, config.thr, pool.resident);
    const wants: ChunkWant[] = [];
    const uploads: { tile: Tile; cls: number; distance: number }[] = [];
    needFrom(cut, 0, wants, uploads);
    if (config.prefetch && frameNo > 0) {
      const ahead = selectCut(root, predicted, config.thr, pool.resident);
      const have = new Set(cut.missing.map((m) => m.tile.index));
      needFrom({ ...ahead, missing: ahead.missing.filter((m) => !have.has(m.tile.index)) }, 1, wants, uploads);
    }
    const needed = new Set(cut.missing.map((m) => m.tile.index));
    for (const key of [...clocks.keys()]) if (!needed.has(key)) clocks.delete(key);
    for (const key of needed) if (!clocks.has(key) && !pool.slotOf.has(key)) clocks.set(key, tNow);
    loader.want(wants);

    uploads.sort((a, b) => a.cls - b.cls || a.tile.level - b.tile.level || a.distance - b.distance);
    let done = 0;
    for (const item of uploads) {
      if (done >= config.uploadsPerFrame) break;
      if (!loader.chunks.has(item.tile.chunk)) continue;
      if (pool.upload(item.tile, loader.chunks, frameNo, protectedTiles)) {
        done++;
        const started = clocks.get(item.tile.index);
        if (started !== undefined) {
          waits.push(now() - started);
          clocks.delete(item.tile.index);
        }
      }
    }

    const draws = cut.draw.filter((t) => pool.resident(t));
    let tris = 0;
    for (const t of draws) {
      pool.touch(t, frameNo);
      everDrawn.add(t.index);
      tris += t.tcount;
      levelHist[t.level]++;
    }
    visibleDrawn++;
    renderer.draw(
      context.getCurrentTexture().createView(),
      frame,
      draws.map((t) => ({ firstIndex: pool.slotFirstIndex(t), triangles: t.tcount, level: t.level })),
      [0.62, 0.72, 0.85, 1],
      params.get('tint') === '1' ? 1 : 0,
    );
    await device.queue.onSubmittedWorkDone();
    const tEnd = now();
    if (!firstFrame && draws.length) {
      firstFrame = { ms: tEnd, bytes: loader.bytesFetched };
    }
    frames.push({ t: tNow, fallback: cut.fallback, tris, draws: draws.length, ms: tEnd - tNow });
    frameNo++;
    if (u >= 1) break;
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  }

  let longest = 0;
  let runStart = -1;
  for (let i = 0; i < frames.length; i++) {
    if (frames[i].fallback) {
      if (runStart < 0) runStart = frames[i].t;
      longest = Math.max(longest, (frames[i + 1]?.t ?? frames[i].t + frames[i].ms) - runStart);
    } else runStart = -1;
  }
  const front = set.tiles[0].offset - 0;
  const frontBytes = Math.min(...set.tiles.map((t) => t.offset), set.chunkBytes);
  const usedTileBytes = [...everDrawn].reduce((n, i) => n + set.tiles[i].length, 0);
  const tris = frames.map((f) => f.tris);
  const ms = frames.map((f) => f.ms);
  const fallbackFrames = frames.filter((f) => f.fallback).length;
  return {
    config,
    frames: frames.length,
    firstFrame: { ...firstFrame!, initMs: b.t.tInit, firstBlockMs: b.t.tFirstBlock },
    fallbackFrames,
    fallbackPct: (100 * fallbackFrames) / frames.length,
    longestFallbackMs: longest,
    needToResident: { p50: percentile(waits, 0.5), p95: percentile(waits, 0.95), p99: percentile(waits, 0.99), n: waits.length },
    requests: loader.requests,
    aborted: loader.aborted,
    mbFetched: loader.bytesFetched / 1e6,
    mbNeverUsed: (loader.bytesFetched - usedTileBytes - frontBytes) / 1e6,
    tilesEverDrawn: everDrawn.size,
    trisMean: tris.reduce((a, c) => a + c, 0) / tris.length,
    trisP95: percentile(tris, 0.95),
    trisMax: Math.max(...tris),
    fullTris: set.fullTris,
    drawsMean: frames.reduce((a, f) => a + f.draws, 0) / frames.length,
    frameMsMean: ms.reduce((a, c) => a + c, 0) / ms.length,
    frameMsP95: percentile(ms, 0.95),
    evictions: pool.evictions,
    uploaded: pool.uploaded,
    decodeMs: pool.decodeMs,
    levelHist,
    timeline: frames.map((f) => [Math.round(f.t), f.fallback ? 1 : 0, f.tris]),
    requestLog: loader.records,
    front,
  };
}

(async () => {
  try {
    const b = await boot();
    if (config.mode === 'stills') (window as any).geoResults = await runStills(b, config);
    else (window as any).geoResults = await runPath(b);
  } catch (e: any) {
    (window as any).geoResults = { error: String(e?.stack ?? e) };
  }
  (window as any).geoDone = true;
})();
