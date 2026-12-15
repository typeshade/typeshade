// Prints the tables of REPORT-latency.md from results/lat/*.json.gz. Usage: node report-latency-tables.cjs [cfg ...]
const fs = require('node:fs');
const path = require('node:path');
const { analyze, load, mean } = require('./analyze-latency.cjs');

const dir = path.join(__dirname, 'results', 'lat');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json.gz'));
const runs = {};
for (const f of files) {
  const m = /^(01|05)-(.+?)(?:-s(\d))?\.json\.gz$/.exec(f);
  if (!m) continue;
  const [, asset, cfg, seed] = m;
  const a = analyze(load(path.join(dir, f)));
  if (a.error) continue;
  (runs[asset] ??= {})[cfg] ??= {};
  runs[asset][cfg][seed ?? '0'] = a;
}
const mainOnly = process.argv.includes('--main');
const only = process.argv.slice(2).filter((a) => a !== '--main');
const f = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? '-' : Number(v).toFixed(d));
const cell = (seeds, get, d = 1) => {
  const keys = Object.keys(seeds).sort();
  const vals = keys.map((k) => get(seeds[k]));
  if (keys.length === 1) return f(vals[0], d);
  return `${f(mean(vals), d)} (${vals.map((v) => f(v, d)).join(' / ')})`;
};
const order = (a, b) => a.localeCompare(b);
const cfgs = (asset) => Object.keys(runs[asset] ?? {}).filter((c) => !only.length || only.includes(c));
const table = (title, head, rows) => {
  console.log(`\n${title}\n`);
  console.log(`| ${head.join(' | ')} |`);
  console.log(`| ${head.map(() => '---').join(' | ')} |`);
  for (const r of rows) console.log(`| ${r.join(' | ')} |`);
};
const MAIN = ['base-0ms', 'base', 'kick', 'h2-f6', 'h1-f12', 'h2-f12', 'h2-f24', 'range0', 'range1', 'group4', 'bundle4', 'bundle8', 'bundle16', 'hz1200', 'hz2000', 'mp', 'D-b8-hz1200', 'D-b8-mp', 'D-b8-h2f12-mp', 'D-h2f24-mp', 'T512-mp', 'T128-mp', 'T512-h600', 'T1-mp', 'T2-mp', 'T512-mp-0ms', 'T512-h600-0ms'];
if (mainOnly) {
  const head = ['Config', 'Seeds', 'Fallback % 01', 'Longest ms 01', 'Req/s 01', 'Never drawn MB 01', 'Cut complete s 01', 'GPU ms med 01', 'Fallback % 05', 'Longest ms 05', 'Req/s 05', 'Never drawn MB 05', 'Cut complete s 05', 'GPU ms med 05'];
  const rows = MAIN.filter((cfg) => runs['01']?.[cfg]).map((cfg) => {
    const one = (asset) => {
      const r = runs[asset][cfg];
      return [cell(r, (a) => a.fallbackPct), cell(r, (a) => a.longestFallbackMs, 0), cell(r, (a) => a.requestsPerS), cell(r, (a) => a.mbNeverDrawn), cell(r, (a) => a.completeS, 2), cell(r, (a) => a.gpuMedian, 3)];
    };
    return [cfg, Object.keys(runs['01'][cfg]).sort().join(','), ...one('01'), ...one('05')];
  });
  table('Main comparison (mean of seeds, then each seed in order)', head, rows);
  process.exit(0);
}
for (const asset of ['01', '05']) {
  const list = cfgs(asset).sort(order);
  const c = (get, d) => (cfg) => cell(runs[asset][cfg], get, d);
  const rows = (cols) => list.map((cfg) => [cfg, ...cols.map((g) => g(cfg))]);
  console.log(`\n## coast_rocks_${asset}`);
  table(
    'Fallback, requests, in flight (mean of seeds, then each seed)',
    ['Config', 'Fallback %', 'Longest fallback ms', 'Requests (path)', 'Requests/s', 'Mean in flight', 'Server in flight', 'Aborted (path)'],
    rows([c((a) => a.fallbackPct), c((a) => a.longestFallbackMs, 0), c((a) => a.requests, 0), c((a) => a.requestsPerS), c((a) => a.meanInFlight, 2), c((a) => a.serverMeanInFlight, 2), c((a) => a.aborted, 0)]),
  );
  table(
    'Bytes',
    ['Config', 'Bytes fetched total MB', 'Bytes on path MB', 'MB/s on path', 'Never drawn MB', 'Cut complete s', 'Bytes to complete MB', 'Requests to complete', 'First frame s', 'Bytes to first frame'],
    rows([c((a) => a.bytesTotal / 1e6), c((a) => a.bytesPath / 1e6), c((a) => a.mbPerS, 2), c((a) => a.mbNeverDrawn), c((a) => a.completeS, 2), c((a) => a.completeBytes / 1e6, 2), c((a) => a.completeRequests, 0), c((a) => a.firstFrameS, 2), c((a) => a.firstFrameBytes, 0)]),
  );
  table(
    'GPU ms per frame',
    ['Config', 'Median', 'p95', 'Max', 'Max submission', 'Upload CPU ms mean', 'Triangles per frame (mean)'],
    rows([c((a) => a.gpuMedian, 3), c((a) => a.gpuP95, 3), c((a) => a.gpuMax, 3), c((a) => a.maxSubmissionMs, 3), c((a) => a.upMs.mean, 3), c((a) => a.trisMean, 0)]),
  );
  table(
    'Loader state during the path',
    ['Config', 'Mean request duration ms', 'Frames with queue above free slots %', 'Frames with empty queue %', 'Server max concurrent'],
    rows([c((a) => a.meanDurationMs, 0), c((a) => a.saturatedPct, 1), c((a) => a.emptyQueuePct, 1), c((a) => a.serverMaxInFlight, 0)]),
  );
  table(
    'Tile-range request cost (client and server)',
    ['Config', 'Tiles per request', 'Bytes per completed request', 'URL length mean', 'URL length max', 'Server build ms mean', 'Server build ms max'],
    rows([c((a) => a.tilesPerReq, 1), c((a) => a.bytesPerReq, 0), c((a) => a.urlLenMean, 0), c((a) => a.urlLenMax, 0), c((a) => a.buildMsMean, 3), c((a) => a.buildMsMax, 3)]),
  );
  const s = (k, p) => c((a) => a.split[k][p], 0);
  table(
    'Need-to-resident split of a tile, ms (P50 / P95), tiles needed during the path',
    ['Config', 'Tiles', 'Total', 'Queue', 'Connection', 'Latency', 'Transfer', 'Decode+upload'],
    list.map((cfg) => [cfg, c((a) => a.tilesNeeded, 0)(cfg), ...['total', 'queue', 'connection', 'latency', 'transfer', 'decodeUpload'].map((k) => `${s(k, 'p50')(cfg)} / ${s(k, 'p95')(cfg)}`)]),
  );
}
