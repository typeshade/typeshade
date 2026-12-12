#!/bin/sh
# Second asset: coast_rocks_05 (same code paths, asset=coast_rocks_05).
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
A="asset=coast_rocks_05"
LN="--dist lognormal --median 80 --sigma 0.6 --bandwidth 12500000 --seed 1 --asset coast_rocks_05"
Z="--latency 0 --asset coast_rocks_05"
run() {
  n=$1; q=$2; s=$3; shift 3
  [ -f results/$n.json ] && grep -q '"results"' results/$n.json && { echo "skip $n"; return; }
  echo "=== $n"; node harness.cjs --name $n --query "$A&$q" --srv "$s" "$@" 2>&1 | grep -v "404\|powerPreference"
}
run 05-full-k1-0ms "mode=full&k=1" "$Z"
run 05-full-k16-0ms "mode=full&k=16" "$Z"
run 05-full-k64-0ms "mode=full&k=64&still=1" "$Z" --shot 1
run 05-lod2-k1-0ms "mode=lod&k=1&thr=2" "$Z"
run 05-lod2-k16-0ms "mode=lod&k=16&thr=2" "$Z"
run 05-lod2-k64-0ms "mode=lod&k=64&thr=2&still=1" "$Z" --shot 1
run 05-lod2-k64-ln "mode=lod&k=64&thr=2" "$LN"
run 05-lod1-k64-0ms "mode=lod&k=64&thr=1" "$Z"
echo ALLDONE05
