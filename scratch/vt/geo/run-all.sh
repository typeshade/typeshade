#!/bin/sh
# Rebuilds nothing. Needs out/data, out/data-nolock, out/data-64k, out/data-128k (build-tiles.mjs) and out/app.js (build.sh).
cd "$(dirname "$0")"
export PLAYWRIGHT_PATH=${PLAYWRIGHT_PATH:-/usr/local/lib/node_modules_global/playwright}
LAT="--dist lognormal --median 80 --sigma 0.6 --bandwidth 12500000"
run() { name=$1; query=$2; seed=$3
  node measure.cjs --port 8092 --query "$query" --srv "$LAT --seed $seed" --json results/$name.json > results/$name.log 2>&1
  echo "$name $(tail -1 results/$name.log | cut -c1-120)"; }
node measure.cjs --port 8092 --query "mode=stills" --shotprefix results/shot --json results/stills-lock.json > results/stills-lock.log 2>&1
node measure.cjs --port 8092 --query "mode=stills&data=/data-nolock" --json results/stills-nolock.json > results/stills-nolock.log 2>&1
echo stills done
for seed in 1 2; do
  for thr in 1 2 4; do run "run-thr$thr-s$seed" "mode=run&thr=$thr" $seed; done
  run "run-thr2-nopre-s$seed" "mode=run&thr=2&prefetch=0" $seed
  run "run-thr2-first64-s$seed" "mode=run&thr=2&first=64" $seed
  run "run-thr2-first128-s$seed" "mode=run&thr=2&first=128" $seed
  run "run-thr2-chunk64k-s$seed" "mode=run&thr=2&data=/data-64k" $seed
  run "run-thr2-chunk128k-s$seed" "mode=run&thr=2&data=/data-128k" $seed
  run "full-s$seed" "mode=full" $seed
done
echo ALLDONE
