#!/bin/sh
# Step 3: v1 (WebP, Hilbert, index) against v2 (BC7, Morton, no index), same latency distributions. SwiftShader.
cd "$(dirname "$0")"
mkdir -p out/results
LN="--dist lognormal --median 80 --sigma 0.6 --bandwidth 12500000"
PA="--dist pareto --xm 50 --alpha 2 --bandwidth 12500000"
for seed in 1 2; do
  for v in v1 v2; do
    a=sand-4k.tsvt; [ $v = v2 ] && a=sand-4k.tsvt2
    node measure.cjs --srv "$LN --seed $seed" --query "mode=path&duration=30&archive=/assets/$a" --json out/results/s3-$v-lognormal-$seed.json
  done
done
for v in v1 v2; do
  a=sand-4k.tsvt; [ $v = v2 ] && a=sand-4k.tsvt2
  node measure.cjs --srv "$PA --seed 1" --query "mode=path&duration=30&archive=/assets/$a" --json out/results/s3-$v-pareto-1.json
done
for f in 65536 262144 1048576; do
  node measure.cjs --srv "$LN --seed 1" --query "mode=pose&pose=far&archive=/assets/sand-4k.tsvt2&first=$f" --json out/results/s3-first-$f.json
done
