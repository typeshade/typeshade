const r = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8'));
const x = r.results || {};
const f = (s) => s && [s.median, s.p95, s.p99, s.max].map((v) => (v == null ? '-' : +v.toFixed(3))).join(' / ');
console.log('exit', r.error || x.error || 'ok', 'stop', JSON.stringify(r.stop), 'chrome', r.chrome);
console.log('smi', JSON.stringify(r.smi), 'mem', r.mem && `${(r.mem.peak / 1e6).toFixed(1)}MB peak`, 'subsAll', JSON.stringify(r.submissionsAll), 'server', JSON.stringify(r.server));
if (x.firstFrame) console.log('first', JSON.stringify(x.firstFrame), 'complete', JSON.stringify(x.complete));
if (x.summary) {
  const s = x.summary;
  console.log('frames', s.frames, 'gpu med/p95/p99/max', f(s.gpuMs), 'maxSub', s.maxSubmissionMs, 'subs/frame', f(s.submissionsPerFrame));
  console.log('cpu', f(s.cpuMs), 'wall', f(s.wallMs), 'raf', f(s.rafMs));
  console.log('tris mean', s.tris.mean, 'p95', s.tris.p95, 'max', s.tris.max, 'pct', s.trisPctOfFull, 'draws mean', s.draws.mean, 'fallback', s.fallbackPct);
}
if (x.load) console.log('load', JSON.stringify({ ...x.load, perCopy: undefined }));
if (x.path) console.log('path', JSON.stringify(x.path), 'total', JSON.stringify(x.total));
