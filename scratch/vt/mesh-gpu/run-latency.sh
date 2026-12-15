#!/bin/sh
# Latency matrix on the real GPU (one browser at a time). Usage: run-latency.sh <cfg-name> "<query extras>" "<server extras>" [asset...] ; env SEEDS="1 2" DUR=20
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
cfg=$1; q=$2; srv=$3; shift 3
assets=${*:-"coast_rocks_01 coast_rocks_05"}
SEEDS=${SEEDS:-"1 2"}
DUR=${DUR:-20}
OUT=${OUT:-results/lat}
for a in $assets; do
  short=$(echo $a | sed 's/coast_rocks_//')
  for s in $SEEDS; do
    n=$short-$cfg-s$s
    [ -f $OUT/$n.json.gz ] && { echo "skip $n"; continue; }
    echo "=== $n"
    node harness.cjs --name $n --outdir $OUT --gz --query "asset=$a&mode=lod&k=64&thr=2&duration=$DUR&$q" \
      --srv "--dist lognormal --median 80 --sigma 0.6 --bandwidth 12500000 --seed $s --asset $a $srv" 2>&1 | grep -v "404\|powerPreference"
    echo "exit $?"
  done
done
