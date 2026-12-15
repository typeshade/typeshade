#!/bin/sh
# Stage 1 rows of REPORT.md rerun with fetch(cache: 'no-store') (the cache lock of step 1 removed). 8K archive, 100 ms + 5 MB/s, SwiftShader.
cd "$(dirname "$0")"
node measure.cjs --latency 100 --bandwidth 5000000 --query "mode=path&duration=30" --json out/results/s1r-100ms.json
node measure.cjs --latency 100 --bandwidth 5000000 --query "mode=path&duration=30&layers=1" --json out/results/s1r-100ms-1layer.json
node measure.cjs --latency 100 --bandwidth 5000000 --query "mode=path&duration=30&mergeGap=4096" --json out/results/s1r-100ms-gap4k.json
node measure.cjs --latency 0 --query "mode=path&duration=30" --json out/results/s1r-0ms.json
