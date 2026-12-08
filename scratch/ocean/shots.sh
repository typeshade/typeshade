#!/bin/sh
# Three screenshots at deviceScaleFactor 2 (the canvas holds 1920x1080 pixels, shown at 960x540 CSS pixels).
cd "$(dirname "$0")/../.."
bun scratch/ocean/run.ts render t=6 dt=0.25 w=1920 h=1080 gx=320 gy=180 wind=10 az=2.5 sun=0.5 dsf=2 shot=shot-calm.png
bun scratch/ocean/run.ts render t=6 dt=0.25 w=1920 h=1080 gx=320 gy=180 wind=16 az=6.0 sun=0.22 dsf=2 shot=shot-sunglint.png
bun scratch/ocean/run.ts render t=6 dt=0.25 w=1920 h=1080 gx=320 gy=180 wind=20 choppy=1.8 fb=0.8 fg=1.3 az=6.0 sun=0.4 el=0.15 r=14 dsf=2 shot=shot-foam.png
