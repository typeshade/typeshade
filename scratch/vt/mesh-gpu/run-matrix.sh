#!/bin/sh
# Sequential run matrix on the real GPU (one browser at a time).
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
LN="--dist lognormal --median 80 --sigma 0.6 --bandwidth 12500000 --seed 1"
Z="--latency 0"
run() { # name query srv [extra]
  n=$1; q=$2; s=$3; shift 3
  [ -f results/$n.json ] && grep -q '"results"' results/$n.json && { echo "skip $n"; return; }
  echo "=== $n"; node harness.cjs --name $n --query "$q" --srv "$s" "$@" 2>&1 | grep -v "404\|powerPreference"; echo "exit $?"
}
for k in 1 16 36; do run full-k$k-0ms "mode=full&k=$k" "$Z"; done
run full-k64-0ms-a "mode=full&k=64&still=1" "$Z" --shot 1
run full-k64-0ms-b "mode=full&k=64" "$Z"
for k in 1 16; do run full-k$k-ln "mode=full&k=$k" "$LN"; done
for k in 1 16 36; do run lod2-k$k-0ms "mode=lod&k=$k&thr=2" "$Z"; run lod2-k$k-ln "mode=lod&k=$k&thr=2" "$LN"; done
run lod2-k64-0ms-a "mode=lod&k=64&thr=2&still=1" "$Z" --shot 1
run lod2-k64-0ms-b "mode=lod&k=64&thr=2" "$Z"
run lod2-k64-ln-a "mode=lod&k=64&thr=2" "$LN"
run lod2-k64-ln-b "mode=lod&k=64&thr=2" "$LN"
run lod1-k64-0ms-a "mode=lod&k=64&thr=1" "$Z"
run lod1-k64-0ms-b "mode=lod&k=64&thr=1" "$Z"
run lod2-k64-0ms-4k "mode=lod&k=64&thr=2&w=3840&h=2160" "$Z" --w 3840 --h 2160
echo ALLDONE
