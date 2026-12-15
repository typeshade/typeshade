#!/bin/sh
# Tile codecs on the static L1 layout, stage 2: 0 ms latency, one run per codec per asset. One browser at a time.
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
MP="horizons=300,600,1200,2000"
B="batch=scene&gapbytes=65536&$MP"
zero() { # name scene extras
  for a in coast_rocks_01 coast_rocks_05; do
    short=$(echo $a | sed 's/coast_rocks_//')
    n=$short-$1-0ms
    [ -f results/codec/$n.json.gz ] && { echo "skip $n"; continue; }
    echo "=== $n"
    node harness.cjs --name $n --outdir results/codec --gz --query "asset=$a&mode=lod&k=64&thr=2&duration=20&$B&$3" --srv "--latency 0 --asset $a --scene $2" 2>&1 | grep -v "404\|powerPreference"
  done
}
zero C0-main L1 "codec=0&decode=main"
zero C0-w2 L1 "codec=0&decode=worker&workers=2"
zero C1-main L1-c1 "codec=1&decode=main"
zero C1-w2 L1-c1 "codec=1&decode=worker&workers=2"
zero C3-main L1-c3 "codec=3&decode=main"
zero C3-w2 L1-c3 "codec=3&decode=worker&workers=2"
zero C3-w4 L1-c3 "codec=3&decode=worker&workers=4"
echo ALLDONE
