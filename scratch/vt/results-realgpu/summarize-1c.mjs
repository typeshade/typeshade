// usage (from scratch/vt): node results-realgpu/summarize-1c.mjs
// Writes results-realgpu/runs-1c.json (runs without the large logs) and prints the tables of REPORT-1c.md.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const variants = ['base', 'sched2', 'nopre', 'chunk64', 'chunk256', 'region'];
const conditions = ['lognormal-s1', 'lognormal-s2', 'pareto-s1', 'pareto-s2', 'heavy-s1'];
const files = readdirSync('out/results1c').filter((f) => /^(base|sched2|nopre|chunk64|chunk256|region)-.*-r1\.json$/.test(f));
const runs = {};
const full = {};
for (const f of files) {
  const r = JSON.parse(readFileSync(`out/results1c/${f}`, 'utf8'));
  const name = f.replace('-r1.json', '');
  full[name] = r;
  const { requestLog, serverLog, timeline, trace, latencies, ...rest } = r;
  runs[name] = rest;
}
writeFileSync('results-realgpu/runs-1c.json', JSON.stringify(runs, null, 1) + '\n');

const ms = (l) => [l.p50, l.p95, l.p99].map(Math.round).join(' / ');
const pct = (r, n) => ((100 * n) / r.frames).toFixed(1) + ' %';
for (const c of conditions) {
  console.log(`\n### ${c}\n`);
  console.log('| Variant | While needed P50 / P95 / P99 ms (n) | 1b metric P50 / P95 / P99 ms | Fallback | Unacceptable | Longest ms | Requests | MB | Waste MB | First frame ms, KB | GPU max ms |');
  console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const v of variants) {
    const r = runs[`${v}-${c}`];
    if (!r) continue;
    console.log(`| ${v} | ${ms(r.currentMs)} (${r.currentMs.count}) | ${ms(r.latencyMs)} | ${pct(r, r.fallbackFrames)} | ${pct(r, r.unacceptableFrames)} | ${Math.round(r.longestFallbackMs)} | ${r.requests} | ${(r.bytes / 1e6).toFixed(2)} | ${(r.wasteBytes / 1e6).toFixed(2)} | ${Math.round(r.firstFrame.ms)}, ${Math.round(r.firstFrame.bytes / 1024)} | ${r.gpu.submissionMs.max.toFixed(3)} |`);
  }
}

const median = (a) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0);
console.log('\n### Tail and connections, all five conditions together\n');
console.log('| Variant | Slow by the 1b metric (> 500 ms) | of them left the view | Slow while needed (> 500 ms) | of them: slots full for over half the wait | Median queue / fetch ms | Slow tiles by level 0 / 1 / 2+ | Connection time that moves bytes | Mean request KB | Aborted | Preempted |');
console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const v of variants) {
  const rs = conditions.map((c) => full[`${v}-${c}`]).filter(Boolean);
  const tail = rs.flatMap((r) => r.tail);
  const slow = tail.filter((t) => t.currentMs > 500);
  const log = rs.flatMap((r) => r.serverLog.filter((e) => /tsvt|chunks-/.test(e.url) && e.headersAt && e.doneAt));
  const move = log.reduce((a, e) => a + (e.doneAt - e.headersAt), 0);
  const hold = log.reduce((a, e) => a + (e.doneAt - e.arrived), 0);
  const sum = (k) => rs.reduce((a, r) => a + r[k], 0);
  console.log(`| ${v} (${rs.length} runs) | ${tail.length} | ${tail.filter((t) => t.left).length} | ${slow.length} | ${slow.filter((t) => t.fullMs > t.currentMs / 2).length} | ${median(slow.map((t) => t.queueMs))} / ${median(slow.map((t) => t.fetchMs))} | ${[0, 1].map((l) => slow.filter((t) => t.level === l).length).join(' / ')} / ${slow.filter((t) => t.level >= 2).length} | ${((100 * move) / hold).toFixed(1)} % | ${(sum('bytes') / sum('requests') / 1024).toFixed(0)} | ${sum('aborted')} | ${sum('preempted')} |`);
}
