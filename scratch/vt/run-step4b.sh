#!/bin/sh
# Step 4, second run: region requests with the same 256 KiB first block as v2, need mode and full mode (whole region, prefetch of the next finer level).
cd "$(dirname "$0")"
LN="--dist lognormal --median 80 --sigma 0.6 --bandwidth 12500000"
PA="--dist pareto --xm 50 --alpha 2 --bandwidth 12500000"
for seed in 1 2 3; do
  node measure.cjs --srv "$LN --seed $seed" --query "mode=path&duration=30&archive=/assets/sand-4k.tsvt3&sched=region&regionMode=need" --json out/results/s4b-need-ln-$seed.json
  node measure.cjs --srv "$LN --seed $seed" --query "mode=path&duration=30&archive=/assets/sand-4k.tsvt3&sched=region&regionMode=full" --json out/results/s4b-full-ln-$seed.json
done
node measure.cjs --srv "$PA --seed 1" --query "mode=path&duration=30&archive=/assets/sand-4k.tsvt3&sched=region&regionMode=need" --json out/results/s4b-need-pareto-1.json
node measure.cjs --srv "$PA --seed 1" --query "mode=path&duration=30&archive=/assets/sand-4k.tsvt3&sched=region&regionMode=full" --json out/results/s4b-full-pareto-1.json
