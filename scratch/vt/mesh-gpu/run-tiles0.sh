#!/bin/sh
# Tile bundle at 0 ms latency, unlimited bandwidth (like base-0ms).
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
OUT=results/lat
for a in coast_rocks_01 coast_rocks_05; do
  short=$(echo $a | sed 's/coast_rocks_//')
  for v in "T512-mp-0ms batch=tiles&tilebytes=524288&horizons=300,600,1200,2000" "T512-h600-0ms batch=tiles&tilebytes=524288"; do
    cfg=${v%% *}; q=${v#* }
    n=$short-$cfg
    [ -f $OUT/$n.json.gz ] && continue
    echo "=== $n"
    node harness.cjs --name $n --outdir $OUT --gz --query "asset=$a&mode=lod&k=64&thr=2&duration=20&$q" --srv "--latency 0 --asset $a" 2>&1 | grep -v "404\|powerPreference"
  done
done
echo ALLDONE0
