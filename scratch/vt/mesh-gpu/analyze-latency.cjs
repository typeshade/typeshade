// Reads results/lat/<name>.json.gz and prints (or returns) the metrics of REPORT-latency.md.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const load = (file) => JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
const pct = (a, p) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const overlap = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

function analyze(rec) {
  const r = rec.results;
  if (!r || r.error) return { error: r && r.error };
  const off = r.clock.offset;
  const serverById = new Map();
  for (const e of rec.server.log) if (e.id) serverById.set(Number(e.id), e);
  const p0 = r.pathStart;
  const p1 = r.pathEnd;
  const win = p1 - p0;
  const reqs = r.reqs;
  const inPath = reqs.filter((q) => q.dispatch >= p0 && q.dispatch <= p1);
  const done = reqs.filter((q) => !q.aborted && q.done);
  let flightMs = 0;
  let serverFlightMs = 0;
  for (const q of reqs) flightMs += overlap(q.dispatch, q.done || q.dispatch, p0, p1);
  for (const e of rec.server.log) serverFlightMs += overlap(e.arrived + off, (e.doneAt || e.arrived) + off, p0, p1);
  const doneInPath = done.filter((q) => q.done >= p0 && q.done <= p1);
  const bytesInPath = doneInPath.reduce((a, q) => a + q.bytes, 0);
  const samples = r.loaderSamples.filter((x) => x.t >= p0 && x.t <= p1);
  const max = Math.max(...samples.map((x) => x.active), 0);
  const idle = samples.filter((x) => x.queued > 0 && x.active < r.config.inflight).length;
  const reqSplit = { dispatchToArrival: [], latency: [], transfer: [], wantToDispatch: [] };
  for (const q of done) {
    const s = serverById.get(q.id);
    if (!s || q.dispatch < p0) continue;
    reqSplit.wantToDispatch.push(q.dispatch - q.wanted);
    reqSplit.dispatchToArrival.push(s.arrived + off - q.dispatch);
    reqSplit.latency.push(s.latency);
    reqSplit.transfer.push(q.done - q.headers);
  }
  const byId = new Map(reqs.map((q) => [q.id, q]));
  const chunkInfo = new Map(r.chunkInfo.map((c) => [c.key, c]));
  const split = { queue: [], connection: [], latency: [], transfer: [], decodeUpload: [], total: [] };
  const KEY = 4096;
  const tilesNeeded = [];
  for (const t of r.tileRecs) {
    if (t.needAt === null || t.needAt < p0 || t.needAt > p1) continue;
    const ci = chunkInfo.get(t.copy * KEY + t.chunk);
    if (!ci) continue;
    const q = byId.get(ci.req);
    const s = q && serverById.get(q.id);
    if (!q || !s) continue;
    const a = t.needAt;
    const b = t.uploadedAt;
    const queue = overlap(a, b, Math.min(q.wanted, q.dispatch), q.dispatch);
    const connection = overlap(a, b, q.dispatch, s.arrived + off);
    const latency = overlap(a, b, s.arrived + off, s.arrived + off + s.latency);
    const transfer = overlap(a, b, s.arrived + off + s.latency, ci.doneAt);
    const lastByte = ci.doneAt;
    const decodeUpload = overlap(a, b, lastByte, b);
    const total = b - a;
    const accounted = queue + connection + latency + transfer + decodeUpload;
    split.queue.push(queue);
    split.connection.push(connection);
    split.latency.push(latency);
    split.transfer.push(transfer);
    split.decodeUpload.push(decodeUpload);
    split.total.push(total);
    tilesNeeded.push({ total, accounted });
  }
  const gaps = tilesNeeded.map((x) => x.total - x.accounted);
  const frames = r.frames;
  let longest = 0;
  let run = 0;
  let prevT = 0;
  for (const f of frames) {
    if (f.fallback) {
      run += f.t - prevT;
      longest = Math.max(longest, run);
    } else run = 0;
    prevT = f.t;
  }
  const gpu = r.summary.gpuMs;
  const scene = reqs.length && reqs[0].batch === 'scene';
  const phaseOf = (t) => {
    const u = (t - p0) / win;
    return u >= 0.28 && u < 0.8 ? 'horizon' : 'other';
  };
  const sceneStats = (sel) => {
    const rs = inPath.filter((q) => sel(q.dispatch));
    const fin = rs.filter((q) => !q.aborted);
    const wantedTiles = rs.reduce((a, q) => a + q.tiles, 0);
    const joined = rs.filter((q) => q.tiles >= 2).reduce((a, q) => a + q.tiles, 0);
    const spanB = fin.reduce((a, q) => a + q.spanBytes, 0);
    const wantB = fin.reduce((a, q) => a + q.wantedBytes, 0);
    const ss = samples.filter((x) => sel(x.t) && x.queued > 0);
    const queuedSum = ss.reduce((a, x) => a + x.queued, 0);
    return {
      requests: rs.length,
      tilesPerReq: mean(rs.map((q) => q.tiles)),
      spanTilesPerReq: mean(rs.map((q) => q.spanTiles)),
      spanKB: mean(rs.map((q) => q.spanBytes)) / 1024,
      joinedPct: wantedTiles ? (100 * joined) / wantedTiles : null,
      fillPct: spanB ? (100 * wantB) / spanB : null,
      gapMB: (spanB - wantB) / 1e6,
      runs0PerTilePct: queuedSum ? (100 * ss.reduce((a, x) => a + x.runs0, 0)) / queuedSum : null,
      runsGPerTilePct: queuedSum ? (100 * ss.reduce((a, x) => a + x.runsG, 0)) / queuedSum : null,
    };
  };
  const sceneAll = scene ? sceneStats(() => true) : null;
  const scenePhase = scene ? { horizon: sceneStats((t) => phaseOf(t) === 'horizon'), other: sceneStats((t) => phaseOf(t) === 'other') } : null;
  const gapMBTotal = scene ? reqs.filter((q) => !q.aborted).reduce((a, q) => a + (q.spanBytes - q.wantedBytes), 0) / 1e6 : null;
  return {
    scene: sceneAll,
    scenePhase,
    gapMBTotal,
    spansPerFrame: scene ? r.path.requests / r.frames.length : null,
    indexBytes: r.total.indexBytes ?? null,
    bootBytes: r.total.bootBytes ?? null,
    fallbackPct: r.summary.fallbackPct,
    longestFallbackMs: longest,
    requests: r.path.requests,
    requestsPerS: r.path.requests / (win / 1000),
    meanInFlight: flightMs / win,
    serverMeanInFlight: serverFlightMs / win,
    maxInFlight: max,
    idleSlotFramesPct: samples.length ? (100 * idle) / samples.length : null,
    meanQueued: mean(samples.map((x) => x.queued)),
    aborted: r.path.aborted,
    abortedTotal: r.total.aborted,
    bytesPath: r.path.bytes,
    bytesTotal: r.total.bytesFetched,
    mbPerS: r.path.bytes / 1e6 / (win / 1000),
    mbNeverDrawn: r.total.mbNeverDrawn,
    completeS: r.complete ? (r.complete.fromNav - 0) / 1000 : null,
    completeBytes: r.complete ? r.complete.bytes : null,
    completeRequests: r.complete ? r.complete.requests : null,
    firstFrameS: r.firstFrame ? r.firstFrame.fromNav / 1000 : null,
    firstFrameBytes: r.firstFrame ? r.firstFrame.bytes : null,
    gpuMedian: gpu.p50 ?? gpu.median,
    gpuP95: gpu.p95,
    gpuMax: gpu.max,
    maxSubmissionMs: r.summary.maxSubmissionMs,
    trisMean: r.summary.tris.mean,
    meanDurationMs: flightMs / Math.max(1, inPath.length),
    saturatedPct: samples.length ? (100 * samples.filter((x) => x.queued > r.config.inflight - x.active).length) / samples.length : null,
    emptyQueuePct: samples.length ? (100 * samples.filter((x) => x.queued === 0).length) / samples.length : null,
    serverMaxInFlight: (() => {
      const ev = [];
      for (const e of rec.server.log) {
        ev.push([e.arrived, 1], [e.doneAt || e.arrived, -1]);
      }
      ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      let c = 0;
      let m = 0;
      for (const [, d] of ev) m = Math.max(m, (c += d));
      return m;
    })(),
    upMs: r.summary.upMs,
    tilesNeeded: split.total.length,
    split: Object.fromEntries(Object.entries(split).map(([k, v]) => [k, { p50: pct(v, 50), p95: pct(v, 95), mean: mean(v) }])),
    splitGapP50: pct(gaps, 50),
    reqSplit: Object.fromEntries(Object.entries(reqSplit).map(([k, v]) => [k, { p50: pct(v, 50), p95: pct(v, 95), mean: mean(v) }])),
    urlLenMean: mean(reqs.map((q) => q.urlLen ?? 0)),
    urlLenMax: Math.max(...reqs.map((q) => q.urlLen ?? 0), 0),
    buildMsMean: mean(rec.server.log.filter((e) => e.buildMs !== undefined).map((e) => e.buildMs)),
    buildMsMax: Math.max(...rec.server.log.map((e) => e.buildMs ?? 0), 0),
    tilesPerReq: mean(reqs.filter((q) => q.tiles).map((q) => q.tiles)),
    bytesPerReq: mean(reqs.filter((q) => !q.aborted && q.done).map((q) => q.bytes)),
    stop: rec.stop,
    winS: win / 1000,
  };
}

module.exports = { analyze, load, pct, mean };
if (require.main === module) {
  for (const f of process.argv.slice(2)) console.log(path.basename(f), JSON.stringify(analyze(load(f)), null, 1));
}
