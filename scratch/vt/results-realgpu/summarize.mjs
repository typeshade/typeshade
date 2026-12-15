// usage (from scratch/vt): node results-realgpu/summarize.mjs
// Copies each run of out/results into results-realgpu/ without the large logs and prints the tables.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const names = readdirSync('out/results').filter((f) => /^(v\d-.*|still-.*|trial)\.json$/.test(f)).sort();
const runs = {};
for (const name of names) {
  const { requestLog, serverLog, timeline, trace, ...rest } = JSON.parse(readFileSync(`out/results/${name}`, 'utf8'));
  runs[name.replace('.json', '')] = rest;
}
writeFileSync('results-realgpu/runs.json', JSON.stringify(runs, null, 1) + '\n');

const paths = names.filter((n) => /^v\d-/.test(n)).map((n) => `${n.replace('.json', '')}=out/results/${n}`);
console.log(execFileSync(process.execPath, ['report-1b.mjs', ...paths]).toString().replace('(SwiftShader runs)', ''));
console.log('| Run | Frames | fps | Frame ms median / p95 / p99 | GPU submission ms median / p95 / max | Submit-to-done ms median / p95 / max | Hit rate | Tiles uploaded | Evictions |');
console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const [label, r] of Object.entries(runs).filter(([k]) => /^v\d-/.test(k))) {
  const { submissionMs: s, submitToDoneMs: d, frameMs: f } = r.gpu;
  console.log(`| ${label} | ${r.frames} | ${r.fps.toFixed(1)} | ${f.median.toFixed(1)} / ${f.p95.toFixed(1)} / ${f.p99.toFixed(1)} | ${s.median.toFixed(3)} / ${s.p95.toFixed(3)} / ${s.max.toFixed(3)} | ${d.median.toFixed(1)} / ${d.p95.toFixed(1)} / ${d.max.toFixed(0)} | ${(100 * r.hitRate).toFixed(1)} % | ${r.tilesUploaded} | ${r.evictions} |`);
}
