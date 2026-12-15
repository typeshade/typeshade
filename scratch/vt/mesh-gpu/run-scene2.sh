#!/bin/sh
# Scene layout step 2: best layout (L1, gap 64 KiB) with h2 at 6/12/24 in flight, gap 256 KiB, and 0 ms. One browser at a time.
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
MP="horizons=300,600,1200,2000"
B="batch=scene&gapbytes=65536&$MP"
SEEDS="1 2" ./run-latency.sh S-L1-g64-h2f6 "$B&inflight=6" "--scene L1 --protocol h2"
SEEDS="1 2" ./run-latency.sh S-L1-g64-h2f12 "$B&inflight=12" "--scene L1 --protocol h2"
SEEDS="1 2 3 4" ./run-latency.sh S-L1-g64-h2f24 "$B&inflight=24" "--scene L1 --protocol h2"
SEEDS="1 2" ./run-latency.sh S-L1-g256 "batch=scene&gapbytes=262144&$MP" "--scene L1"
for a in coast_rocks_01 coast_rocks_05; do
  short=$(echo $a | sed 's/coast_rocks_//')
  n=$short-S-L1-g64-0ms
  [ -f results/lat/$n.json.gz ] && continue
  echo "=== $n"
  node harness.cjs --name $n --outdir results/lat --gz --query "asset=$a&mode=lod&k=64&thr=2&duration=20&$B" --srv "--latency 0 --asset $a --scene L1" 2>&1 | grep -v "404\|powerPreference"
done
echo ALLDONE
