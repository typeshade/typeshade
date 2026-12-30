#!/bin/sh
# One path run on the desktop GPU.
# usage: run-one.sh <variant> <0ms|lognormal|pareto|heavy> <seed> <repeat> [seconds]
# variant: v1 | base (v2, 1b scheduler) | sched2 | nopre (sched2 without prefetch) | chunk64 | chunk256 | region (v3 full, sched2)
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1 VT_GPU=1
v2=archive=/assets/sand-4k.tsvt2
case "$1" in
  v1) q="archive=/assets/sand-4k.tsvt" ;;
  base) q="$v2" ;;
  sched2) q="$v2&sched=v2" ;;
  nopre) q="$v2&sched=v2&prefetch=0" ;;
  chunk64) q="$v2&sched=v2&chunks=64" ;;
  chunk256) q="$v2&sched=v2&chunks=256" ;;
  region) q="archive=/assets/sand-4k.tsvt3&sched=v2" ;;
  *) echo "unknown variant $1"; exit 2 ;;
esac
case "$2" in
  0ms) srv="--latency 0" ;;
  lognormal) srv="--dist lognormal --median 80 --sigma 0.6 --bandwidth 12500000" ;;
  pareto) srv="--dist pareto --xm 50 --alpha 2 --bandwidth 12500000" ;;
  heavy) srv="--dist lognormal --median 160 --sigma 0.6 --bandwidth 12500000" ;;
  *) echo "unknown condition $2"; exit 2 ;;
esac
mkdir -p out/results1c
nvidia-smi --query-gpu=utilization.gpu,memory.used --format=csv,noheader
node -r ./results-realgpu/desktop.cjs measure.cjs --srv "$srv --seed $3" \
  --query "mode=path&duration=${5:-30}&$q" --json "out/results1c/$1-$2-s$3-r$4.json" >out/results1c/last.log 2>&1
code=$?
grep -E 'STOP|Error|error|failed|^\{' out/results1c/last.log | node -e '
for (const line of require("fs").readFileSync(0, "utf8").split("\n")) {
  if (!line.startsWith("{")) { if (line) console.log(line.slice(0, 300)); continue; }
  const r = JSON.parse(line);
  const p = (l) => [l.p50, l.p95, l.p99].map(Math.round).join("/");
  const pct = (n) => (100 * n / r.frames).toFixed(1);
  console.log(`frames ${r.frames} fallback ${pct(r.fallbackFrames)}% unacceptable ${pct(r.unacceptableFrames)}% longest ${Math.round(r.longestFallbackMs)} need ${p(r.latencyMs)} (n=${r.latencyMs.count}) current ${p(r.currentMs)} (n=${r.currentMs.count})`);
  console.log(`req ${r.requests} MB ${(r.bytes / 1e6).toFixed(2)} unused ${(r.unusedBytes / 1e6).toFixed(2)} waste ${(r.wasteBytes / 1e6).toFixed(2)} tiles ${r.tilesUploaded} evict ${r.evictions} first ${Math.round(r.firstFrame.ms)}ms aborted ${r.aborted} preempted ${r.preempted} memHits ${r.memoryHits} predPasses ${r.predictedPasses} p99req ${Math.round(r.p99RequestMs)} errors ${r.errors.length}`);
  const t = r.tail, med = (k) => t.length ? t.map((x) => x[k]).sort((a, b) => a - b)[t.length >> 1] : 0;
  const slow = t.filter((x) => x.currentMs > 500), m2 = (k) => slow.length ? slow.map((x) => x[k]).sort((a, b) => a - b)[slow.length >> 1] : 0;
  console.log(`tail>500ms ${t.length} leftView ${t.filter((x) => x.left).length}; still >500ms in the current need ${slow.length}: median queue ${m2("queueMs")} slotsFull ${m2("fullMs")} fetch ${m2("fetchMs")}`);
  console.log(`gpu ${JSON.stringify(r.gpu.submissionMs)}`);
}'
echo "exit $code"
exit $code
