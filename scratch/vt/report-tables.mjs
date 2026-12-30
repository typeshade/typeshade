import { readFileSync } from 'node:fs';
const load = (f) => JSON.parse(readFileSync(new URL(`./out/results/${f}.json`, import.meta.url), 'utf8'));
const rows = [
  ['path, throttle 0 ms', 'path-0ms'],
  ['path, 100 ms + 5 MB/s', 'path-100ms'],
  ['path, 100 ms + 5 MB/s, 1 atlas layer (225 slots)', 'path-100ms-1layer'],
  ['path, 100 ms + 5 MB/s, merge gap 4 KiB', 'path-100ms-gap4k'],
];
console.log('| Run | Frames | fps | Fallback frames | Hit rate | Requests | req/s | MB | KB/s | Tiles | Evictions | Mean fetch ms | Latency p50 / p95 / max ms |');
console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const [name, f] of rows) {
  const r = load(f);
  const l = r.latencyMs;
  console.log(`| ${name} | ${r.frames} | ${r.fps.toFixed(1)} | ${r.fallbackFrames} (${((100 * r.fallbackFrames) / r.frames).toFixed(1)} %) | ${(100 * r.hitRate).toFixed(1)} % | ${r.requests} | ${r.requestsPerSecond.toFixed(1)} | ${(r.bytes / 1e6).toFixed(2)} | ${(r.bytesPerSecond / 1e3).toFixed(0)} | ${r.tilesUploaded} | ${r.evictions} | ${(r.meanFetchMs ?? 0).toFixed(0)} | ${l.p50.toFixed(0)} / ${l.p95.toFixed(0)} / ${l.max.toFixed(0)} |`);
}
console.log('\n| Still | Frames to settle | Requests | KB | Tiles | Latency p50 / max ms |');
console.log('| --- | --- | --- | --- | --- | --- |');
for (const [name, f] of [['close', 'still-close'], ['mid', 'still-mid'], ['far', 'still-far'], ['mid, page-table colours', 'still-debug']]) {
  const r = load(f);
  console.log(`| ${name} | ${r.frames} | ${r.requests} | ${(r.bytes / 1e3).toFixed(0)} | ${r.tilesUploaded} | ${r.latencyMs.p50.toFixed(0)} / ${r.latencyMs.max.toFixed(0)} |`);
}
