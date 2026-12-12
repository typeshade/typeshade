import { readFileSync, readdirSync, existsSync } from 'node:fs';
const dir = new URL('./results/', import.meta.url).pathname;
const load = (f) => JSON.parse(readFileSync(dir + f, 'utf8'));
const f1 = (x) => (x == null ? '-' : x.toFixed(1));
const f0 = (x) => (x == null ? '-' : Math.round(x).toString());
const f2 = (x) => (x == null ? '-' : x.toFixed(2));
const rows = readdirSync(dir).filter((f) => /^run-.*\.json$/.test(f)).sort();
console.log('| Run | First frame ms (bytes) | Fallback frames | Longest fallback ms | Need-to-resident P50 / P95 / P99 ms (n) | Requests (aborted) | MB fetched | MB never used | Triangles per frame mean / P95 / max (mean % of full) | Frame ms mean / P95 | Evictions |');
console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const f of rows) {
  const r = load(f);
  if (r.error) { console.log(`| ${f} | error ${r.error} |`); continue; }
  const n = r.needToResident;
  console.log(`| ${f.replace('.json', '')} | ${f0(r.firstFrame.ms)} (${r.firstFrame.bytes}) | ${f1(r.fallbackPct)} % (${r.fallbackFrames} of ${r.frames}) | ${f0(r.longestFallbackMs)} | ${f0(n.p50)} / ${f0(n.p95)} / ${f0(n.p99)} (${n.n}) | ${r.requests} (${r.aborted}) | ${f2(r.mbFetched)} | ${f2(r.mbNeverUsed)} | ${f0(r.trisMean)} / ${f0(r.trisP95)} / ${f0(r.trisMax)} (${f1((100 * r.trisMean) / r.fullTris)} %) | ${f1(r.frameMsMean)} / ${f1(r.frameMsP95)} | ${r.evictions} |`);
}
console.log('\nFull download baseline');
console.log('| Run | First frame ms | Bytes | Requests | All chunks fetched ms |');
console.log('| --- | --- | --- | --- | --- |');
for (const f of readdirSync(dir).filter((f) => /^full-.*\.json$/.test(f)).sort()) {
  const r = load(f);
  console.log(`| ${f.replace('.json', '')} | ${f0(r.firstFrame.ms)} | ${r.firstFrame.bytes} | ${r.requests} | ${f0(r.firstFrame.fetchedMs)} |`);
}
for (const f of ['stills-lock.json', 'stills-nolock.json']) {
  if (!existsSync(dir + f)) continue;
  const r = load(f);
  console.log(`\nCrack pixels, ${f.replace('.json', '')} (12 poses, 640 x 360)`);
  console.log('| Threshold px | Mean triangles (% of full-resolution render) | Crack pixels total | Crack pixels max in a pose | Poses with a crack | Silhouette shrink px total | Silhouette grow px total |');
  console.log('| --- | --- | --- | --- | --- | --- | --- |');
  for (const thr of [...new Set(r.rows.map((x) => x.thr))]) {
    const at = r.rows.filter((x) => x.thr === thr);
    const tris = at.reduce((n, x) => n + x.lodTris, 0) / at.length;
    const ref = at.reduce((n, x) => n + x.refTris, 0) / at.length;
    console.log(`| ${thr} | ${f0(tris)} (${f1((100 * tris) / ref)} %) | ${at.reduce((n, x) => n + x.crack, 0)} | ${Math.max(...at.map((x) => x.crack))} | ${at.filter((x) => x.crack > 0).length} of ${at.length} | ${at.reduce((n, x) => n + x.shrink, 0)} | ${at.reduce((n, x) => n + x.grow, 0)} |`);
  }
}
