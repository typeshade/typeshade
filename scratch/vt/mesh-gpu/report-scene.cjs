// Tables of the "Scene layout (COG-style, static files)" section. Usage: node report-scene.cjs [cfg ...]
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
  base: 'baseline (h1, 6)', 'range1': 'A1 range gap 1', 'h2-f24': 'h2, 24 (600 ms)', 'D-h2f24-mp': 'h2, 24 + 4 poses', 'D-b8-mp': 'chunk bundle 8 + 4 poses', 'T512-mp': 'tile bundle 512 KiB + 4 poses', 'base-0ms': '0 ms reference', 'T512-mp-0ms': 'tile bundle + 4 poses, 0 ms',
};
const only = process.argv.slice(2);
const sceneCfgs = (asset) => Object.keys(runs[asset] ?? {}).filter((c) => c.startsWith('S-')).sort();
const cols = [
  ['Fallback %', (a) => a.fallbackPct, 1], ['Longest ms', (a) => a.longestFallbackMs, 0], ['Requests', (a) => a.requests, 0], ['Req/s', (a) => a.requestsPerS, 1], ['Mean in flight', (a) => a.meanInFlight, 2], ['Aborted', (a) => a.aborted, 0],
  ['Fetched MB', (a) => a.bytesTotal / 1e6, 1], ['Never drawn MB (incl. gap)', (a) => a.mbNeverDrawn, 1], ['of it gap bytes MB (fetched span minus wanted)', (a) => a.gapMBTotal, 1],
  ['Cut complete s', (a) => a.completeS, 2], ['MB to cut complete', (a) => a.completeBytes / 1e6, 2], ['First frame s', (a) => a.firstFrameS, 2], ['Bytes to first frame', (a) => a.firstFrameBytes, 0],
  ['GPU ms med', (a) => a.gpuMedian, 3], ['GPU ms p95', (a) => a.gpuP95, 3], ['GPU ms max', (a) => a.gpuMax, 3],
  ['Need-to-resident P50 / P95 ms', null],
  ['Spans per frame', (a) => a.spansPerFrame, 2], ['Span length KB (mean)', (a) => a.scene?.spanKB, 0], ['Wanted tiles per request', (a) => a.scene?.tilesPerReq, 1], ['Tiles in span per request', (a) => a.scene?.spanTilesPerReq, 1],
  ['Wanted tiles that shared a request with another wanted tile %', (a) => a.scene?.joinedPct, 1], ['Wanted bytes / span bytes %', (a) => a.scene?.fillPct, 1],
  ['Queued-tile runs at gap 0 per queued tile %', (a) => a.scene?.runs0PerTilePct, 1], ['Queued-tile runs at the gap G per queued tile %', (a) => a.scene?.runsGPerTilePct, 1],
  ['Horizon part: joined %', (a) => a.scenePhase?.horizon.joinedPct, 1], ['Horizon part: wanted/span bytes %', (a) => a.scenePhase?.horizon.fillPct, 1], ['Horizon part: runs gap 0 per tile %', (a) => a.scenePhase?.horizon.runs0PerTilePct, 1], ['Horizon part: wanted tiles per request', (a) => a.scenePhase?.horizon.tilesPerReq, 1],
  ['Overview/orbit part: joined %', (a) => a.scenePhase?.other.joinedPct, 1], ['Overview/orbit part: wanted/span bytes %', (a) => a.scenePhase?.other.fillPct, 1], ['Overview/orbit part: runs gap 0 per tile %', (a) => a.scenePhase?.other.runs0PerTilePct, 1], ['Overview/orbit part: wanted tiles per request', (a) => a.scenePhase?.other.tilesPerReq, 1],
];
for (const asset of ['01', '05']) {
  console.log(`\n### coast_rocks_${asset}\n`);
  const rows = [...Object.keys(NAMES), ...sceneCfgs(asset)].filter((c) => runs[asset]?.[c] && (!only.length || only.includes(c) || NAMES[c]));
  console.log(`| Metric | ${rows.map((c) => NAMES[c] ?? c).join(' | ')} |`);
  console.log(`| --- | ${rows.map(() => '---').join(' | ')} |`);
  console.log(`| Seeds | ${rows.map((c) => Object.keys(runs[asset][c]).sort().join(',')).join(' | ')} |`);
  for (const [name, get, d] of cols) {
    if (get) console.log(`| ${name} | ${rows.map((c) => (c.startsWith('S-') || !/^(Spans|Span|Wanted|Tiles in|Queued|Horizon|Overview|of it)/.test(name) ? cell(runs[asset][c], get, d) : '-')).join(' | ')} |`);
    else console.log(`| ${name} | ${rows.map((c) => `${cell(runs[asset][c], (a) => a.split.total.p50, 0)} / ${cell(runs[asset][c], (a) => a.split.total.p95, 0)}`).join(' | ')} |`);
  }
}
