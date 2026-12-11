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
  first: num('first', 256),
  thrs: (params.get('thrs') ?? '1,2,4').split(',').map(Number),
};
const W = 640;
const H = 360;
const t0 = performance.now();
const now = () => performance.now() - t0;

const stage = (s: string) => ((window as any).geoStage = s);
const percentile = (values: number[], p: number) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))];
};

async function boot() {
  await MeshoptDecoder.ready;
  const adapter = await navigator.gpu.requestAdapter();
  stage('device');
  const device = await adapter!.requestDevice();
  device.lost.then((i) => console.error('device lost', i.reason, i.message));
  device.addEventListener('uncapturederror', (e: any) => console.error('gpu error', e.error?.message));
  Object.assign(window, { keepAdapter: adapter, keepDevice: device });
  const format: GPUTextureFormat = 'rgba8unorm';
  stage('configured');
  const tInit = now();
  const first = await fetch(`${config.data}/c0.bin`, { cache: 'no-store', headers: config.first < 256 ? { Range: `bytes=0-${config.first * 1024 - 1}` } : {} });
  const firstBytes = new Uint8Array(await first.arrayBuffer());
  const tFirstBlock = now();
  const set = parseFirstBlock(firstBytes.buffer.slice(firstBytes.byteOffset, firstBytes.byteOffset + firstBytes.byteLength));
  const slots = config.mode === 'stills' || config.mode === 'full' ? set.tiles.length : config.slots;
  stage('parsed');
  stage('pool');
  const pool = new TilePool(device, set, slots);
  const renderer = new Renderer(device, format, W, H, { min: set.boundsMin, step: set.boundsStep });
  renderer.bind(pool.vertexBuffer, pool.indexBuffer);
  stage('renderer');
  const loader = new ChunkLoader(config.data, config.inflight, now);
  loader.seed(0, firstBytes, firstBytes.length < set.chunkBytes);
  loader.bytesFetched = firstBytes.length;
  loader.requests = 1;
  return { device, set, pool, renderer, loader, t: { tInit, tFirstBlock } };
}

type Boot = Awaited<ReturnType<typeof boot>>;

async function runPath(b: Boot) {
  const { device, set, pool, renderer, loader } = b;
  const root = set.root;
  const protectedTiles = new Set<number>(set.tiles.filter((t) => t.level <= 1).map((t) => t.index));
  const focus: Vec3 = [(root.lo[0] + root.hi[0]) / 2, (root.lo[1] + root.hi[1]) / 2 - 0.3, (root.lo[2] + root.hi[2]) / 2];
  pool.upload(root, loader.slice.bind(loader), 0, protectedTiles);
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
      if (!loader.has(m.tile.chunk, m.tile.offset - m.tile.chunk * set.chunkBytes, m.tile.length)) out.push({ chunk: m.tile.chunk, cls, level: m.tile.level, distance: m.distance });
    }
  };

  loader.onChunk = () => {};
  for (;;) {
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    const tNow = now();
    const u = Math.min(1, (tNow - startPath) / config.duration);
    const pose: Pose = frameNo === 0 ? pathPose(0, focus) : pathPose(u, focus);
    stage('frame' + frameNo);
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
      if (!loader.has(item.tile.chunk, item.tile.offset - item.tile.chunk * set.chunkBytes, item.tile.length)) continue;
      if (pool.upload(item.tile, loader.slice.bind(loader), frameNo, protectedTiles)) {
        done++;
        const started = clocks.get(item.tile.index);
        if (started !== undefined) {
          waits.push(now() - started);
          clocks.delete(item.tile.index);
        }
      }
    }

    stage('draw' + frameNo);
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
      renderer.offscreen.createView(),
      frame,
      draws.map((t) => ({ firstIndex: pool.slotFirstIndex(t), triangles: t.tcount, level: t.level })),
      [0.62, 0.72, 0.85, 1],
      params.get('tint') === '1' ? 1 : 0,
    );
    stage('wait' + frameNo);
    await device.queue.onSubmittedWorkDone();
    const tEnd = now();
    if (!firstFrame && draws.length) {
      firstFrame = { ms: tEnd, bytes: loader.bytesFetched };
    }
    frames.push({ t: tNow, fallback: cut.fallback, tris, draws: draws.length, ms: tEnd - tNow });
    frameNo++;
    if (u >= 1) break;
  }

  let longest = 0;
  let runStart = -1;
  for (let i = 0; i < frames.length; i++) {
    if (frames[i].fallback) {
      if (runStart < 0) runStart = frames[i].t;
      longest = Math.max(longest, (frames[i + 1]?.t ?? frames[i].t + frames[i].ms) - runStart);
    } else runStart = -1;
  }
  const frontBytes = Math.min(...set.tiles.map((t) => t.offset), set.chunkBytes);
  const usedTileBytes = [...everDrawn].reduce((n, i) => n + set.tiles[i].length, 0);
  const tris = frames.map((f) => f.tris);
  const ms = frames.map((f) => f.ms);
  const fallbackFrames = frames.filter((f) => f.fallback).length;
  return {
    config,
    frames: frames.length,
    firstFrame: { ...firstFrame!, absMs: firstFrame!.ms + t0, initMs: b.t.tInit, firstBlockMs: b.t.tFirstBlock },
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
  };
}

async function runFull(b: Boot) {
  const { set, pool, renderer, loader, device } = b;
  const chunks = [...new Set(set.tiles.map((t) => t.chunk))];
  await new Promise<void>((done) => {
    const pump = () => {
      loader.want(chunks.filter((c) => !loader.chunks.has(c)).map((c) => ({ chunk: c, cls: 0, level: 0, distance: 0 })));
      if (chunks.every((c) => loader.chunks.has(c))) done();
    };
    loader.onChunk = pump;
    pump();
  });
  const tFetched = now();
  const leaves = set.tiles.filter((t) => t.children.length === 0);
  for (const t of leaves) pool.upload(t, loader.slice.bind(loader), 0, new Set());
  const tUploaded = now();
  renderer.draw(
    renderer.offscreen.createView(),
    makeFrame(pathPose(0.45, [(set.root.lo[0] + set.root.hi[0]) / 2, (set.root.lo[1] + set.root.hi[1]) / 2, (set.root.lo[2] + set.root.hi[2]) / 2]), W, H),
    leaves.map((t) => ({ firstIndex: pool.slotFirstIndex(t), triangles: t.tcount, level: t.level })),
    [0.6, 0.7, 0.85, 1],
    0,
  );
  await renderer.readback();
  return { config, firstFrame: { ms: now(), absMs: now() + t0, bytes: loader.bytesFetched, fetchedMs: tFetched, uploadedMs: tUploaded }, requests: loader.requests, mbFetched: loader.bytesFetched / 1e6, device: !!device };
}

(async () => {
  try {
    const b = await boot();
    if (config.mode === 'stills') (window as any).geoResults = await runStills(b, config);
    else if (config.mode === 'full') (window as any).geoResults = await runFull(b);
    else (window as any).geoResults = await runPath(b);
  } catch (e: any) {
    (window as any).geoResults = { error: String(e?.stack ?? e), stage: (window as any).geoStage };
  }
  (window as any).geoDone = true;
})();
