#!/bin/sh
# Step 4: per-level requests (v2) against progressive region requests (v3). SwiftShader.
cd "$(dirname "$0")"
mkdir -p out/results out/traces
LN="--dist lognormal --median 80 --sigma 0.6 --bandwidth 12500000"
PA="--dist pareto --xm 50 --alpha 2 --bandwidth 12500000"
for seed in 1 2 3; do
  node measure.cjs --srv "$LN --seed $seed" --query "mode=path&duration=30&archive=/assets/sand-4k.tsvt2&sched=level" --json out/results/s4-level-ln-$seed.json
  node measure.cjs --srv "$LN --seed $seed" --query "mode=path&duration=30&archive=/assets/sand-4k.tsvt3&sched=region" --json out/results/s4-region-ln-$seed.json
done
node measure.cjs --srv "$PA --seed 1" --query "mode=path&duration=30&archive=/assets/sand-4k.tsvt2&sched=level" --json out/results/s4-level-pareto-1.json
node measure.cjs --srv "$PA --seed 1" --query "mode=path&duration=30&archive=/assets/sand-4k.tsvt3&sched=region" --json out/results/s4-region-pareto-1.json
node measure.cjs --srv "--dist lognormal --median 160 --sigma 0.6 --bandwidth 12500000 --seed 1" --query "mode=path&duration=30&archive=/assets/sand-4k.tsvt2&sched=level" --json out/results/s4-level-ln160-1.json
node measure.cjs --srv "--dist lognormal --median 160 --sigma 0.6 --bandwidth 12500000 --seed 1" --query "mode=path&duration=30&archive=/assets/sand-4k.tsvt3&sched=region" --json out/results/s4-region-ln160-1.json
for v in 0 1 2 3 4 5 6 7; do
  node measure.cjs --query "mode=path&duration=25&archive=/assets/sand-4k.tsvt2&trace=1&variant=$v" --json out/traces/raw-v$v.json
done
