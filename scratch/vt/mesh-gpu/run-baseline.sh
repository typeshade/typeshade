#!/bin/sh
# Step 1: baseline (h1, 6 in flight): 0 ms reference and log-normal seeds 1 and 2, both assets.
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
for a in coast_rocks_01 coast_rocks_05; do
  short=$(echo $a | sed 's/coast_rocks_//')
  n=$short-base-0ms
  [ -f results/lat/$n.json.gz ] || { echo "=== $n"; node harness.cjs --name $n --outdir results/lat --gz --query "asset=$a&mode=lod&k=64&thr=2" --srv "--latency 0 --asset $a" 2>&1 | grep -v "404\|powerPreference"; }
done
./run-latency.sh base "" ""
echo BASEDONE
