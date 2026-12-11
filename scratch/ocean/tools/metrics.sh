#!/bin/sh
# usage (from scratch/ocean): sh tools/metrics.sh <scene A-D> <still png> ...
# L*, a*, b*, C*, g1rel and foam of photo-ref/measure.ts, band all, at width 480.
s=$1; shift
for f in "$@"; do
  bun photo-ref/measure.ts --png "$f" photo-ref/masks/render-$s.json --width 480 | awk -F'|' -v n="$(basename $f)" '$3 ~ /all/ {printf "%-28s L %s a %s b %s C %s g1rel %s foam %s\n", n, $6, $7, $8, $9, $16, $17}'
done
