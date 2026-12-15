#!/bin/sh
cd "$(dirname "$0")"
mkdir -p out
bun build-shaders.ts && bun build runtime/main.ts --outfile out/app.js --target browser
bun build runtime/probe.ts --outfile out/probe.js --target browser >/dev/null
cp probe.html out/probe.html
