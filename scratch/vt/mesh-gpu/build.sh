#!/bin/sh
cd "$(dirname "$0")"
mkdir -p out
bun build-shaders.ts && bun build runtime/main.ts --outfile out/app.js --target browser && bun build runtime/bench.ts --outfile out/bench.js --target browser && bun build runtime/decode-worker.ts --outfile out/decode-worker.js --target browser --format iife
