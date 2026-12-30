#!/bin/sh
cd "$(dirname "$0")"
node measure.cjs --latency 0 --query "mode=path&duration=30" --json out/results/path-0ms.json
node measure.cjs --latency 100 --bandwidth 5000000 --query "mode=path&duration=30" --json out/results/path-100ms.json
node measure.cjs --latency 100 --bandwidth 5000000 --query "mode=path&duration=30&layers=1" --json out/results/path-100ms-1layer.json
node measure.cjs --latency 100 --bandwidth 5000000 --query "mode=path&duration=30&mergeGap=4096" --json out/results/path-100ms-gap4k.json
