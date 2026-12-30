// usage: node report-1b.mjs "label=file" ...   prints the standard metric table of stage 1b (SwiftShader runs).
import { readFileSync } from 'node:fs';
const rows = process.argv.slice(2).map((a) => {
  const [label, file] = a.split('=');
  return [label, JSON.parse(readFileSync(file, 'utf8'))];
});
const f = (v, d = 0) => (typeof v === 'number' ? v.toFixed(d) : '-');
console.log('| Run | Time to first frame ms | Bytes / requests to first frame | Need-to-resident P50 / P95 / P99 ms | Fallback frames | Unacceptable frames | Longest fallback ms | Requests | MB | Wasted KB | CPU decode ms | Upload ms | fps |');
console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const [label, r] of rows) {
  const l = r.latencyMs;
  const frames = r.frames;
  console.log(
    `| ${label} | ${f(r.firstFrame?.ms)} | ${f((r.firstFrame?.bytes ?? 0) / 1024)} KB / ${r.firstFrame?.requests} | ${f(l.p50)} / ${f(l.p95)} / ${f(l.p99)} | ${f((100 * r.fallbackFrames) / frames, 1)} % | ${r.unacceptableFrames === undefined ? '-' : f((100 * r.unacceptableFrames) / frames, 1) + ' %'} | ${f(r.longestFallbackMs)} | ${r.requests} | ${f(r.bytes / 1e6, 2)} | ${f((r.wastedBytes ?? 0) / 1024)} | ${f(r.decodeMs)} | ${f(r.uploadMs)} | ${f(r.fps, 1)} |`,
  );
}
