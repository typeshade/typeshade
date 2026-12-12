// Tables of the "Tile codecs on the static L1 layout" section. Usage: node report-codec.cjs [cfg ...] ; full tables go to results/codec-tables.md when --write is given.
const fs = require('node:fs');
const path = require('node:path');
const { analyze, load, mean, pct } = require('./analyze-latency.cjs');
const dirs = [path.join(__dirname, 'results', 'lat'), path.join(__dirname, 'results', 'codec')];
const runs = {};
const raw = {};
for (const dir of dirs)
  for (const f of fs.readdirSync(dir)) {
    const m = /^(01|05)-(.+?)(?:-(s\d|0ms))?\.json\.gz$/.exec(f);
    if (!m) continue;
    let cfg = m[2];
    let seed = m[3] ?? '0';
    if (dir.endsWith('lat')) {
      if (cfg === 'S-L1-g64' && seed.startsWith('s')) cfg = 'C0-main-ref';
      else if (cfg === 'S-L1-g64-0ms' || (cfg === 'S-L1-g64' && seed === '0ms')) {
        cfg = 'C0-main-ref';
        seed = '0ms';
      } else if (/^S-L1-g64$/.test(cfg)) cfg = 'C0-main-ref';
      else continue;
    }
    if (seed === '0' && /-0ms$/.test(cfg)) {
      cfg = cfg.replace(/-0ms$/, '');
      seed = '0ms';
    }
    const rec = load(path.join(dir, f));
    if (!rec.server || !rec.results || rec.results.error) { console.error("BAD", f, rec.results && rec.results.error ? String(rec.results.error).slice(0, 300) : "no server"); continue; }
    const a = analyze(rec);
    if (a.error) continue;
    ((runs[m[1]] ??= {})[cfg] ??= {})[seed] = a;
    ((raw[m[1]] ??= {})[cfg] ??= {})[seed] = rec;
  }
const f = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? '-' : Number(v).toFixed(d));
const sel = (asset, cfg, mode) => {
  const o = runs[asset]?.[cfg] ?? {};
  const keys = Object.keys(o).filter((k) => (mode === '0ms' ? k === '0ms' : k.startsWith('s'))).sort();
  return keys.map((k) => ({ k, a: o[k], r: raw[asset][cfg][k] }));
};
const cell = (items, get, d = 1) => {
  const safe = (g, x) => { try { return g(x.a, x.r); } catch { return null; } };
  const vals = items.map((x) => safe(get, x)).filter((v) => v !== null && v !== undefined && !Number.isNaN(v));
  if (!vals.length) return '-';
  return vals.length === 1 ? f(vals[0], d) : `${f(mean(vals), d)} (${vals.map((v) => f(v, d)).join(' / ')})`;
};
const rr = (r) => r.results;
const nan = (v) => (Number.isNaN(v) ? null : v);
const sumMs = (a) => a.reduce((x, y) => x + y, 0);
const decRecs = (r) => rr(r).decode.poolRecs ?? [];
const asyncRecs = (r) => rr(r).decode.recs ?? [];
const frames = (r) => rr(r).frames;
const metrics = [
  ['Seeds', null],
  ['Fallback %', (a) => a.fallbackPct, 1],
  ['Longest fallback ms', (a) => a.longestFallbackMs, 0],
  ['Fetched MB', (a) => a.bytesTotal / 1e6, 1],
  ['Never drawn MB', (a) => a.mbNeverDrawn, 1],
  ['Cut complete s', (a) => a.completeS, 2],
  ['MB to cut complete', (a) => a.completeBytes / 1e6, 2],
  ['Requests to cut complete', (a) => a.completeRequests, 0],
  ['First frame s', (a) => a.firstFrameS, 2],
  ['Bytes to first frame', (a) => a.firstFrameBytes, 0],
  ['Requests (path)', (a) => a.requests, 0],
  ['Requests per s', (a) => a.requestsPerS, 1],
  ['Aborted', (a) => a.aborted, 0],
  ['Spans per frame', (a) => a.spansPerFrame, 2],
  ['Tiles per request', (a) => a.scene?.tilesPerReq, 1],
  ['Wanted bytes / span bytes %', (a) => a.scene?.fillPct, 1],
  ['GPU ms median', (a) => a.gpuMedian, 3],
  ['GPU ms p95', (a) => a.gpuP95, 3],
  ['GPU ms max', (a) => a.gpuMax, 3],
  ['Frame CPU ms median', (a, r) => rr(r).summary.cpuMs.median, 2],
  ['Frame CPU ms p95', (a, r) => rr(r).summary.cpuMs.p95, 2],
  ['rAF interval ms median', (a, r) => rr(r).summary.rafMs.median, 1],
  ['rAF interval ms p95', (a, r) => rr(r).summary.rafMs.p95, 1],
  ['rAF interval ms max', (a, r) => rr(r).summary.rafMs.max, 0],
  ['Frames in path', (a, r) => rr(r).summary.frames, 0],
  ['Tiles uploaded (run)', (a, r) => rr(r).total.uploaded, 0],
  ['Sync decode on main: mean ms per tile', (a, r) => (decRecs(r).length ? sumMs(decRecs(r).map((x) => x.ms)) / decRecs(r).length : null), 3],
  ['Sync decode on main: p95 ms per tile (0.1 ms timer)', (a, r) => (decRecs(r).length ? pct(decRecs(r).map((x) => x.ms), 95) : null), 2],
  ['Sync decode on main: ms per MB of payload', (a, r) => (decRecs(r).length ? sumMs(decRecs(r).map((x) => x.ms)) / (sumMs(decRecs(r).map((x) => x.bytesIn)) / 1e6) : null), 1],
  ['Sync decode on main: total ms (run)', (a, r) => (decRecs(r).length ? sumMs(decRecs(r).map((x) => x.ms)) : null), 0],
  ['Async stage (inflate on main or worker): mean ms per tile', (a, r) => (asyncRecs(r).length ? sumMs(asyncRecs(r).map((x) => x.ms)) / asyncRecs(r).length : null), 3],
  ['Async stage: p95 ms per tile', (a, r) => (asyncRecs(r).length ? pct(asyncRecs(r).map((x) => x.ms), 95) : null), 2],
  ['Async stage: round trip, mean ms (submit to result)', (a, r) => (asyncRecs(r).length ? sumMs(asyncRecs(r).map((x) => x.wall)) / asyncRecs(r).length : null), 2],
  ['Async stage: ms per MB of payload', (a, r) => (asyncRecs(r).length ? sumMs(asyncRecs(r).map((x) => x.ms)) / (sumMs(asyncRecs(r).map((x) => x.bytesIn)) / 1e6) : null), 1],
  ['Main-thread decode busy per frame: mean ms (sync decode + handlers)', (a, r) => frames(r).reduce((s, x) => s + x.decMs + x.cbMs, 0) / frames(r).length, 3],
  ['Main-thread decode busy per frame: p95 ms', (a, r) => pct(frames(r).map((x) => x.decMs + x.cbMs), 95), 2],
  ['Main-thread decode busy per frame: max ms', (a, r) => Math.max(...frames(r).map((x) => x.decMs + x.cbMs)), 1],
  ['Uploads per frame (mean)', (a, r) => frames(r).reduce((s, x) => s + x.uploads, 0) / frames(r).length, 2],
  ['Decoder init ms (workers: all ready; main: Draco)', (a, r) => rr(r).decode.initMs, 0],
  ['Boot request ms', (a, r) => rr(r).decode.bootFetchMs, 0],
  ['Decodes requested / dropped unused (worker or inflate)', (a, r) => rr(r).decode.requested, 0, (a, r) => rr(r).decode.wasted],
  ['Tiles ever drawn', (a, r) => rr(r).total.tilesEverDrawn, 0],
  ['Evictions (run)', (a, r) => rr(r).total.evictions, 0],
  ['Pool slots', (a, r) => rr(r).total.slots, 0],
  ['GPU pool bytes (vertex + index buffers) MB', (a, r) => rr(r).total.poolBytes / 1e6, 1],
  ['GPU memory wrapped buffers peak MB (all buffers)', (a, r) => r.mem.peak / 1e6, 1],
  ['nvidia-smi peak MB', (a, r) => r.smi.peak, 0],
  ['CPU: tile payload held by the loader MB', (a, r) => rr(r).decode.chunkBytes / 1e6, 1],
  ['CPU: JS heap used MB at path end', (a, r) => (rr(r).decode.jsHeap ?? 0) / 1e6, 1],
  ['Largest GPU submission ms (10 ms rule)', (a, r) => r.submissionsAll.max, 3],
  ['Stopped by the 10 ms rule', (a, r) => (r.stop ? 1 : 0), 0],
];
const NAMES = {
  'C0-main-ref': 'C0 main (committed runs)',
  'C0-main': 'C0 main (rerun)',
  'C0-w2': 'C0 worker 2',
  'C1-main': 'C1 deflate, main',
  'C1-w2': 'C1 deflate, worker 2',
  'C3-main': 'C3 Draco, main',
  'C3-w2': 'C3 Draco, worker 2',
  'C3-w4': 'C3 Draco, worker 4',
  'C3-main-g50': 'C3 Draco, main, G scaled (49,848 / 46,858 B)',
};
const mode = process.argv.includes('--0ms') ? '0ms' : 'ln';
const only = process.argv.slice(2).filter((x) => !x.startsWith('--'));
for (const asset of ['01', '05']) {
  const cfgs = Object.keys(runs[asset] ?? {}).filter((c) => sel(asset, c, mode).length && (!only.length || only.includes(c))).sort((a, b) => (NAMES[a] ? Object.keys(NAMES).indexOf(a) : 99) - (NAMES[b] ? Object.keys(NAMES).indexOf(b) : 99) || a.localeCompare(b));
  console.log(`\n### coast_rocks_${asset} (${mode === '0ms' ? '0 ms latency' : 'log-normal 80 ms median, sigma 0.6, 12.5 MB/s; mean of seeds (each seed)'})\n`);
  console.log(`| Metric | ${cfgs.map((c) => NAMES[c] ?? c).join(' | ')} |`);
  console.log(`| --- | ${cfgs.map(() => '---').join(' | ')} |`);
  for (const [name, get, d, get2] of metrics) {
    if (!get) console.log(`| ${name} | ${cfgs.map((c) => sel(asset, c, mode).map((x) => x.k).join(',')).join(' | ')} |`);
    else console.log(`| ${name} | ${cfgs.map((c) => (get2 ? `${cell(sel(asset, c, mode), get, d)} / ${cell(sel(asset, c, mode), get2, d)}` : cell(sel(asset, c, mode), get, d))).join(' | ')} |`);
  }
}
