// Prints the tables of the "Tile-range bundling" section of REPORT-latency.md. Usage: node report-tiles.cjs
const fs = require('node:fs');
const path = require('node:path');
const { analyze, load, mean } = require('./analyze-latency.cjs');
const dir = path.join(__dirname, 'results', 'lat');
const runs = {};
for (const f of fs.readdirSync(dir)) {
  const m = /^(01|05)-(.+?)(?:-s(\d))?\.json\.gz$/.exec(f);
  if (!m) continue;
  const a = analyze(load(path.join(dir, f)));
  if (a.error) continue;
  ((runs[m[1]] ??= {})[m[2]] ??= {})[m[3] ?? '0'] = a;
}
const f = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? '-' : Number(v).toFixed(d));
const cell = (seeds, get, d = 1) => {
  const keys = Object.keys(seeds).sort();
  const vals = keys.map((k) => get(seeds[k]));
  return keys.length === 1 ? f(vals[0], d) : `${f(mean(vals), d)} (${vals.map((v) => f(v, d)).join(' / ')})`;
};
const NAMES = {
  base: 'baseline (h1, 6, chunk)', 'base-0ms': '0 ms reference', 'bundle8': 'chunk bundle 8, 600 ms', 'D-b8-mp': 'chunk bundle 8 + 4 poses',
  'T512-mp': 'tile bundle 512 KiB + 4 poses', 'T128-mp': 'tile bundle 128 KiB + 4 poses', 'T2-mp': 'tile bundle 2 tiles + 4 poses', 'T1-mp': 'tile bundle 1 tile + 4 poses',
  'T512-h600': 'tile bundle 512 KiB, 600 ms', 'T512-mp-0ms': 'tile bundle 512 KiB + 4 poses, 0 ms', 'T512-h600-0ms': 'tile bundle 512 KiB, 600 ms, 0 ms',
};
const list = Object.keys(NAMES);
const cols = [
  ['Fallback %', (a) => a.fallbackPct, 1], ['Longest ms', (a) => a.longestFallbackMs, 0], ['Requests', (a) => a.requests, 0], ['Req/s', (a) => a.requestsPerS, 1], ['Mean in flight', (a) => a.meanInFlight, 2], ['Aborted', (a) => a.aborted, 0],
  ['Fetched MB', (a) => a.bytesTotal / 1e6, 1], ['Never drawn MB', (a) => a.mbNeverDrawn, 1], ['Never drawn % of fetched', (a) => (100 * a.mbNeverDrawn * 1e6) / a.bytesTotal, 1],
  ['Cut complete s', (a) => a.completeS, 2], ['MB to cut complete', (a) => a.completeBytes / 1e6, 2], ['First frame s', (a) => a.firstFrameS, 2], ['Bytes to first frame', (a) => a.firstFrameBytes, 0],
  ['GPU ms med', (a) => a.gpuMedian, 3], ['GPU ms p95', (a) => a.gpuP95, 3], ['GPU ms max', (a) => a.gpuMax, 3], ['Upload CPU ms', (a) => a.upMs.mean, 3],
  ['Need-to-resident P50 / P95 ms', null], ['Tiles per request', (a) => a.tilesPerReq, 1], ['Bytes per done request', (a) => a.bytesPerReq, 0],
];
for (const asset of ['01', '05']) {
  console.log(`\n### coast_rocks_${asset}\n`);
  const rows = list.filter((c) => runs[asset][c]);
  console.log(`| Metric | ${rows.map((c) => NAMES[c]).join(' | ')} |`);
  console.log(`| --- | ${rows.map(() => '---').join(' | ')} |`);
  console.log(`| Seeds | ${rows.map((c) => Object.keys(runs[asset][c]).sort().join(',')).join(' | ')} |`);
  for (const [name, get, d] of cols) {
    if (get) console.log(`| ${name} | ${rows.map((c) => (name.startsWith('Tiles per') && /^(base|bundle|D-)/.test(c) ? '-' : cell(runs[asset][c], get, d))).join(' | ')} |`);
    else console.log(`| ${name} | ${rows.map((c) => `${cell(runs[asset][c], (a) => a.split.total.p50, 0)} / ${cell(runs[asset][c], (a) => a.split.total.p95, 0)}`).join(' | ')} |`);
  }
}
