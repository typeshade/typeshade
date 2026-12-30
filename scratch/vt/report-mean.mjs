// usage: node report-mean.mjs "label=file1,file2,file3" ...   mean over runs of the metrics of report-1b.mjs
import { readFileSync } from 'node:fs';
const m = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const f = (v, d = 0) => v.toFixed(d);
console.log('| Variant (mean of runs) | Runs | TTFF ms | Need-to-resident P50 / P95 / P99 ms | Fallback frames | Unacceptable frames | Longest fallback ms | Requests | MB | Wasted MB | fps |');
console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const a of process.argv.slice(2)) {
  const [label, files] = a.split('=');
  const rs = files.split(',').map((x) => JSON.parse(readFileSync(x, 'utf8')));
  const g = (fn) => m(rs.map(fn));
  console.log(`| ${label} | ${rs.length} | ${f(g((r) => r.firstFrame.ms))} | ${f(g((r) => r.latencyMs.p50))} / ${f(g((r) => r.latencyMs.p95))} / ${f(g((r) => r.latencyMs.p99))} | ${f(g((r) => (100 * r.fallbackFrames) / r.frames), 1)} % | ${r0(rs)} | ${f(g((r) => r.longestFallbackMs))} | ${f(g((r) => r.requests))} | ${f(g((r) => r.bytes / 1e6), 2)} | ${f(g((r) => (r.wastedBytes ?? 0) / 1e6), 2)} | ${f(g((r) => r.fps), 1)} |`);
}
function r0(rs) {
  return rs[0].unacceptableFrames === undefined ? '-' : (m(rs.map((r) => (100 * r.unacceptableFrames) / r.frames))).toFixed(1) + ' %';
}
