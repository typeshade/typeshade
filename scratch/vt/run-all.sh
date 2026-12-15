#!/bin/sh
cd "$(dirname "$0")"
mkdir -p out/results stills
node measure.cjs --query "mode=pose&pose=close" --shot stills/close.png --json out/results/still-close.json
node measure.cjs --query "mode=pose&pose=mid" --shot stills/mid.png --json out/results/still-mid.json
node measure.cjs --query "mode=pose&pose=far" --shot stills/far.png --json out/results/still-far.json
node measure.cjs --query "mode=pose&pose=mid&debug=1" --shot stills/mid-pagetable.png --json out/results/still-debug.json
node measure.cjs --latency 0 --query "mode=path&duration=30" --json out/results/path-0ms.json
node measure.cjs --latency 100 --bandwidth 5000000 --query "mode=path&duration=30" --json out/results/path-100ms.json
node measure.cjs --latency 100 --bandwidth 5000000 --query "mode=path&duration=30&layers=1" --json out/results/path-100ms-1layer.json
node measure.cjs --latency 100 --bandwidth 5000000 --query "mode=path&duration=30&mergeGap=4096" --json out/results/path-100ms-gap4k.json
