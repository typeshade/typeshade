#!/bin/sh
# One 30 s path run on the desktop GPU. usage: run-one.sh <v1|v2> <0ms|lognormal|pareto> <seed> <repeat>
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1 VT_GPU=1
a=sand-4k.tsvt
[ "$1" = v2 ] && a=sand-4k.tsvt2
case "$2" in
  0ms) srv="--latency 0" ;;
  lognormal) srv="--dist lognormal --median 80 --sigma 0.6 --bandwidth 12500000" ;;
  pareto) srv="--dist pareto --xm 50 --alpha 2 --bandwidth 12500000" ;;
  *) echo "unknown condition $2"; exit 2 ;;
esac
nvidia-smi --query-gpu=utilization.gpu,memory.used --format=csv,noheader
node -r ./results-realgpu/desktop.cjs measure.cjs --srv "$srv --seed $3" \
  --query "mode=path&duration=30&archive=/assets/$a" --json "out/results/$1-$2-s$3-r$4.json" >out/results/last.log 2>&1
code=$?
grep -E 'STOP|Error|^\{' out/results/last.log | node -e '
for (const line of require("fs").readFileSync(0, "utf8").split("\n")) {
  if (!line.startsWith("{")) { if (line) console.log(line); continue; }
  const r = JSON.parse(line);
  console.log(`frames ${r.frames} fallback ${r.fallbackFrames} hit ${r.hitRate.toFixed(3)} req ${r.requests} bytes ${r.bytes} p50/95/99 ${[r.latencyMs.p50, r.latencyMs.p95, r.latencyMs.p99].map(Math.round).join("/")} first ${Math.round(r.firstFrame.ms)} errors ${r.errors.length}`);
  console.log(`gpu ${JSON.stringify(r.gpu.submissionMs)} frame ${JSON.stringify(r.gpu.frameMs)}`);
}'
echo "exit $code"
exit $code
