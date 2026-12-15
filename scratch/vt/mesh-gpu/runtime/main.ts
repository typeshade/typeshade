import { type Frame } from '../../geo/runtime/camera';
import { type Setup, Planner, nextFrame, percentile, setup, summary } from './gpu';
import { loadFull, runFullPath, stillFull } from './full';
import { Lod, KEY, type LodFrame } from './lod';
import type { Batch } from './loader';
import { copyTable, farPlane, makeSceneFrame, placeCopies, scenePose, setAsset, spec, type Placement } from './scene';

const params = new URLSearchParams(location.search);
const num = (k: string, d: number) => Number(params.get(k) ?? d);
const config = {
  asset: params.get('asset') ?? 'coast_rocks_01',
  mode: params.get('mode') ?? 'lod',
  k: num('k', 1),
  thr: num('thr', 2),
  width: num('w', 1920),
  height: num('h', 1080),
  duration: num('duration', 20) * 1000,
  uploads: num('uploads', 24),
  uploadMsCap: num('uploadcap', 6),
  inflight: num('inflight', 6),
  horizon: num('horizon', 600),
  horizons: params.get('horizons'),
  batch: params.get('batch') ?? 'none',
  gap: num('gap', 0),
  maxrun: num('maxrun', 8),
  group: num('group', 4),
  bundlen: num('bundlen', 8),
  kick: num('kick', 0),
  tilebytes: num('tilebytes', 524288),
  tilemax: num('tilemax', 1000),
  gapbytes: num('gapbytes', 0),
  spanmax: num('spanmax', 1048576),
  bootbytes: num('bootbytes', 262144),
  poolMB: num('poolmb', 256),
  targetMs: num('target', 4.5),
  initialTris: num('inittris', 300000),
  concurrency: num('conc', 4),
  still: num('still', 0),
  stillU: num('stillu', 0.45),
  holdMax: num('holdmax', 120) * 1000,
  tint: num('tint', 0),
  codec: num('codec', 0),
  decode: params.get('decode') ?? 'main',
  workers: num('workers', 2),
};
const t0 = performance.now();
const rel = () => performance.now() - t0;

window.__frame = 0;
window.__phase = 'start';
window.vtDone = false;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function gpuByFrame(firstFrame: number) {
  const byFrame = new Map<number, { ms: number; subs: number; max: number }>();
  for (const e of window.__gpuLog) {
    if (e.frame < firstFrame) continue;
    const cur = byFrame.get(e.frame) ?? { ms: 0, subs: 0, max: 0 };
    cur.ms += e.ms;
    cur.subs++;
    cur.max = Math.max(cur.max, e.ms);
    byFrame.set(e.frame, cur);
  }
  return byFrame;
}

async function waitStill(label: string) {
  if (!config.still) return;
  window.__phase = label;
  const end = performance.now() + 30000;
  while (!(window as any).__stillDone && performance.now() < end) await sleep(100);
}

async function runFull(s: Setup, placements: Placement[], planner: Planner) {
  window.__phase = 'loading';
  const load = await loadFull(s, config.k, config.concurrency, rel);
  window.__phase = 'loaded';
  const loadedAt = performance.now();
  await stillFull(s, load, config.k, planner, 0, config.tint);
  const firstFrame = { fromNav: performance.now(), fromScript: rel(), bytes: load.fetchedBytes, loadedFromScript: loadedAt - t0, loadedFromNav: loadedAt };
  window.__phase = 'running';
  const { frames, firstFrame: firstId } = await runFullPath(s, load, config.k, placements, planner, config.duration, config.tint);
  await sleep(1000);
  const g = gpuByFrame(firstId + 1);
  const rows = frames.map((f) => ({ ...f, gpuMs: g.get(f.frame)?.ms ?? null, gpuSubs: g.get(f.frame)?.subs ?? 0, gpuMax: g.get(f.frame)?.max ?? null }));
  const withGpu = rows.filter((r) => r.gpuMs !== null);
  if (config.still) await stillFull(s, load, config.k, planner, config.stillU, config.tint);
  await waitStill('still');
  const trisFull = load.items[0].tris * config.k;
  return {
    firstFrame,
    load: { ...load, items: undefined },
    frames: rows,
    summary: {
      frames: rows.length,
      gpuMs: summary(withGpu.map((r) => r.gpuMs as number)),
      framesWithGpu: withGpu.length,
      submissionsPerFrame: summary(rows.map((r) => r.submissions)),
      maxSubmissionMs: Math.max(...withGpu.map((r) => r.gpuMax as number)),
      cpuMs: summary(rows.map((r) => r.cpuMs)),
      wallMs: summary(rows.map((r) => r.wallMs)),
      rafMs: summary(rows.slice(1).map((r) => r.raf)),
      tris: summary(rows.map((r) => r.tris)),
      trisPctOfFull: (100 * (rows.reduce((a, r) => a + r.tris, 0) / rows.length)) / trisFull,
      draws: summary(rows.map((r) => r.draws)),
    },
  };
}

async function runLod(s: Setup, placements: Placement[], planner: Planner) {
  const lod = new Lod(
    s,
    placements,
    {
      thr: config.thr,
      k: config.k,
      horizon: config.horizon,
      horizons: config.horizons ? config.horizons.split(',').map(Number) : [config.horizon],
      loader: { maxInFlight: config.inflight, batch: config.batch as Batch, gap: config.gap, maxRun: config.maxrun, group: config.group, bundleN: config.bundlen, kick: config.kick, tileBytes: config.tilebytes, tileMax: config.tilemax, gapBytes: config.gapbytes, spanMax: config.spanmax },
      uploadsPerFrame: config.uploads,
      uploadMsCap: config.uploadMsCap,
      poolBytes: config.poolMB * 1024 * 1024,
      tint: config.tint,
      bootBytes: config.bootbytes,
      decode: { codec: config.codec, mode: config.decode as 'main' | 'worker', workers: config.workers },
    },
    planner,
    rel,
  );
  window.__phase = 'loading';
  await lod.boot();
  let clock = { offset: 0, rtt: Infinity };
  for (let i = 0; i < 9; i++) {
    const a = performance.now();
    const server = Number(await (await fetch('/__now', { cache: 'no-store' })).text());
    const b = performance.now();
    if (b - a < clock.rtt) clock = { offset: (a + b) / 2 - server, rtt: b - a };
  }
  const far = farPlane(config.k);
  const startPose = scenePose(0, config.k);
  const startFrame = makeSceneFrame(startPose, s.width, s.height, far);
  let firstFrame: { fromNav: number; fromScript: number; bytes: number; requests: number } | null = null;
  let complete: { fromNav: number; fromScript: number; bytes: number; requests: number; frames: number } | null = null;
  const holdFrames: LodFrame[] = [];
  const holdStart = performance.now();
  for (;;) {
    await nextFrame();
    window.__frame++;
    const r = lod.step(startFrame, [startFrame], window.__frame);
    await s.device.queue.onSubmittedWorkDone();
    holdFrames.push(r);
    if (!firstFrame && r.tris > 0) firstFrame = { fromNav: performance.now(), fromScript: rel(), bytes: lod.loader.bytesFetched, requests: lod.loader.requests };
    if (!r.fallback && r.tris > 0) {
      complete = { fromNav: performance.now(), fromScript: rel(), bytes: lod.loader.bytesFetched, requests: lod.loader.requests, frames: holdFrames.length };
      break;
    }
    if (performance.now() - holdStart > config.holdMax) break;
  }
  window.__phase = 'loaded';
  const evictionsAtStart = lod.pool.evictions;
  const bytesAtStart = lod.loader.bytesFetched;
  const requestsAtStart = lod.loader.requests;
  const uploadedAtStart = lod.pool.uploaded;
  const decodeAtStart = lod.pool.decodeMs;
  const upMsAtStart = lod.pool.uploadMs;
  const upBytesAtStart = lod.pool.uploadBytes;
  lod.prev = null;
  window.__phase = 'running';
  const start = await nextFrame();
  const firstId = window.__frame + 1;
  const rows: (LodFrame & { t: number; frame: number; wallMs: number; cpuMs: number; raf: number })[] = [];
  let previous = start;
  for (;;) {
    const t = await nextFrame();
    window.__frame++;
    const u = Math.min(1, (t - start) / config.duration);
    const pose = scenePose(u, config.k);
    const frame = makeSceneFrame(pose, s.width, s.height, far);
    const c0 = performance.now();
    const predicted = lod.predictedFrames(pose, t, far);
    const r = lod.step(frame, predicted, window.__frame);
    const cpu = performance.now() - c0;
    await s.device.queue.onSubmittedWorkDone();
    rows.push({ ...r, t: t - start, frame: window.__frame, wallMs: performance.now() - c0, cpuMs: cpu, raf: t - previous });
    previous = t;
    if (u >= 1) break;
  }
  const pathEnd = performance.now();
  await sleep(1000);
  const g = gpuByFrame(firstId);
  const out = rows.map((r) => ({ ...r, gpuMs: g.get(r.frame)?.ms ?? null, gpuSubs: g.get(r.frame)?.subs ?? 0, gpuMax: g.get(r.frame)?.max ?? null }));
  const withGpu = out.filter((r) => r.gpuMs !== null);
  const fallbackFrames = out.filter((r) => r.fallback).length;
  const usedBytes = [...lod.everDrawn].reduce((n, key) => n + lod.set.tiles[key % KEY].length, 0);
  const chunk0Copies = [...lod.loader.chunks.keys()].filter((k) => k % KEY === lod.frontKey).length;
  const result = {
    clock,
    holdStart,
    pathStart: start,
    pathEnd,
    frontMatter: lod.frontMatter,
    chunk0Copies,
    reqs: lod.loader.reqs,
    loaderSamples: lod.loader.samples,
    chunkInfo: [...lod.loader.chunkInfo].map(([key, v]) => ({ key, ...v })),
    tileRecs: lod.tileRecs,
    firstFrame,
    complete,
    holdFrames: holdFrames.length,
    frames: out,
    summary: {
      frames: out.length,
      gpuMs: summary(withGpu.map((r) => r.gpuMs as number)),
      framesWithGpu: withGpu.length,
      submissionsPerFrame: summary(out.map((r) => r.submissions)),
      maxSubmissionMs: Math.max(...withGpu.map((r) => r.gpuMax as number)),
      cpuMs: summary(out.map((r) => r.cpuMs)),
      selMs: summary(out.map((r) => r.selMs)),
      decMs: summary(out.map((r) => r.decMs)),
      cbMs: summary(out.map((r) => r.cbMs)),
      upMs: summary(out.map((r) => r.upMs)),
      encMs: summary(out.map((r) => r.encMs)),
      wallMs: summary(out.map((r) => r.wallMs)),
      rafMs: summary(out.slice(1).map((r) => r.raf)),
      tris: summary(out.map((r) => r.tris)),
      trisPctOfFull: (100 * (out.reduce((a, r) => a + r.tris, 0) / out.length)) / (lod.set.fullTris * config.k),
      draws: summary(out.map((r) => r.draws)),
      visibleCopies: summary(out.map((r) => r.visibleCopies)),
      fallbackFrames,
      fallbackPct: (100 * fallbackFrames) / out.length,
    },
    path: {
      evictions: lod.pool.evictions - evictionsAtStart,
      evictionsTotal: lod.pool.evictions,
      requests: lod.loader.requests - requestsAtStart,
      aborted: lod.loader.aborted,
      bytes: lod.loader.bytesFetched - bytesAtStart,
      uploaded: lod.pool.uploaded - uploadedAtStart,
      decodeMs: lod.pool.decodeMs - decodeAtStart,
      writeMs: lod.pool.uploadMs - upMsAtStart,
      uploadBytes: lod.pool.uploadBytes - upBytesAtStart,
    },
    decode: {
      plan: lod.dec.plan,
      codec: lod.codec,
      workers: config.workers,
      initMs: lod.dec.initMs,
      initEndFromScript: lod.dec.initEnd - t0,
      workerReadyMs: lod.dec.workerReadyMs,
      bootFetchMs: lod.bootFetchMs,
      requested: lod.dec.requested,
      wasted: lod.dec.wasted,
      heldBytes: lod.dec.held,
      recs: lod.dec.recs,
      poolRecs: lod.pool.decodeRecs,
      jsHeap: (performance as any).memory?.usedJSHeapSize ?? null,
      chunkBytes: [...lod.loader.chunks.values()].reduce((a, c) => a + c.length, 0),
    },
    total: {
      bytesFetched: lod.loader.bytesFetched,
      requests: lod.loader.requests,
      aborted: lod.loader.aborted,
      uploaded: lod.pool.uploaded,
      uploadBytes: lod.pool.uploadBytes,
      decodeMs: lod.pool.decodeMs,
      writeMs: lod.pool.uploadMs,
      evictions: lod.pool.evictions,
      slots: lod.pool.slots,
      peakResident: lod.pool.peakResident,
      poolBytes: lod.pool.slots * (lod.set.slotVerts * 8 + lod.set.slotTris * 12),
      tilesEverDrawn: lod.everDrawn.size,
      mbNeverUsed: (lod.loader.bytesFetched - usedBytes) / 1e6,
      mbNeverDrawn: (lod.loader.bytesFetched - chunk0Copies * lod.frontMatter - lod.indexBytes - usedBytes) / 1e6,
      indexBytes: lod.indexBytes,
      bootBytes: lod.bootBytes,
      usedBytes,
      tilesPerCopy: lod.set.tiles.length,
    },
  };
  if (config.still) {
    const f = makeSceneFrame(scenePose(config.stillU, config.k), s.width, s.height, far);
    const end = performance.now() + config.holdMax;
    for (;;) {
      await nextFrame();
      window.__frame++;
      const r = lod.step(f, [f], window.__frame);
      await s.device.queue.onSubmittedWorkDone();
      if (!r.fallback || performance.now() > end) break;
    }
    await waitStill('still');
  }
  return result;
}

(async () => {
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  const results: Record<string, unknown> = { config, adapter: null };
  try {
    window.__phase = 'setup';
    setAsset(config.asset);
    const placements = placeCopies(config.k, spec.pivot);
    const s0 = performance.now();
    const s = await setup(canvas, config.width, config.height, copyTable(placements));
    results.setup = { ms: performance.now() - s0, adapter: s.adapterInfo, limits: s.limits, format: s.format };
    const planner = new Planner(config.targetMs, config.initialTris);
    Object.assign(results, config.mode === 'full' ? await runFull(s, placements, planner) : await runLod(s, placements, planner));
    results.gpuLogLength = window.__gpuLog.length;
  } catch (e: any) {
    results.error = String(e?.stack ?? e);
  }
  results.phase = window.__phase;
  window.vtResults = results;
  window.vtDone = true;
})();
