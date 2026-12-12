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
const only = process.argv.slice(2);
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
    ['Config', 'Median', 'p95', 'Max', 'Max submission', 'Upload CPU ms mean'],
    rows([c((a) => a.gpuMedian, 3), c((a) => a.gpuP95, 3), c((a) => a.gpuMax, 3), c((a) => a.maxSubmissionMs, 3), c((a) => a.upMs.mean, 3)]),
  );
  const s = (k, p) => c((a) => a.split[k][p], 0);
  table(
    'Need-to-resident split of a tile, ms (P50 / P95), tiles needed during the path',
    ['Config', 'Tiles', 'Total', 'Queue', 'Connection', 'Latency', 'Transfer', 'Decode+upload'],
    list.map((cfg) => [cfg, c((a) => a.tilesNeeded, 0)(cfg), ...['total', 'queue', 'connection', 'latency', 'transfer', 'decodeUpload'].map((k) => `${s(k, 'p50')(cfg)} / ${s(k, 'p95')(cfg)}`)]),
  );
}
