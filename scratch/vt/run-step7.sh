#!/bin/sh
# Step 7: HTTP/1.1 against HTTP/2, same archive (v2, per-level requests), same latency draws, with and without loss.
cd "$(dirname "$0")"
LN="--dist lognormal --median 80 --sigma 0.6 --bandwidth 12500000 --seed 1"
for loss in 0 0.01; do
  node measure.cjs --srv "$LN --loss $loss --protocol h1" --query "mode=path&duration=30&archive=/assets/sand-4k.tsvt2&sched=level" --json out/results/s7-h1-c6-loss$loss.json
  node measure.cjs --srv "$LN --loss $loss --protocol h2" --query "mode=path&duration=30&archive=/assets/sand-4k.tsvt2&sched=level" --json out/results/s7-h2-c6-loss$loss.json
  node measure.cjs --srv "$LN --loss $loss --protocol h2" --query "mode=path&duration=30&archive=/assets/sand-4k.tsvt2&sched=level&concurrency=24" --json out/results/s7-h2-c24-loss$loss.json
done
