#!/bin/sh
cd "$(dirname "$0")"
export PLAYWRIGHT_PATH=${PLAYWRIGHT_PATH:-/usr/local/lib/node_modules_global/playwright}
LAT="--dist lognormal --median 80 --sigma 0.6 --bandwidth 12500000"
run() { name=$1; query=$2; seed=$3; shift 3
  node measure.cjs --port 8092 --query "$query" --srv "$LAT --seed $seed" --json results/$name.json > results/$name.log 2>&1
  tail -1 results/$name.log | cut -c1-400; }
for seed in 1 2; do
  for thr in 1 2 4; do run "run-thr$thr-s$seed" "mode=run&thr=$thr" $seed; done
  run "run-thr2-nopre-s$seed" "mode=run&thr=2&prefetch=0" $seed
  run "run-thr2-first128-s$seed" "mode=run&thr=2&first=128" $seed
  run "full-s$seed" "mode=full" $seed
done
