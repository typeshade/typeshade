#!/bin/sh
# Screenshots at deviceScaleFactor 2 (the canvas holds 1920x1080 pixels, shown at 960x540 CSS pixels).
cd "$(dirname "$0")/../.."
R="bun scratch/ocean/run.ts render t=6 dt=0.25 w=1920 h=1080 gx=320 gy=180 dsf=2"
$R wind=10 az=2.5 sun=0.5 shot=shot-calm.png
$R wind=16 az=6.0 sun=0.22 shot=shot-sunglint.png
$R wind=20 choppy=1.8 fb=0.8 fg=1.3 az=6.0 sun=0.4 el=0.15 r=14 shot=shot-foam.png
$R wind=12 tx=40 tz=0 az=-1.57 el=0.55 r=12 hgt=2 sun=0.9 shot=shot-shallow.png
$R wind=12 tx=62 tz=10 az=3.14 el=0.1 r=40 hgt=2.5 sun=0.6 shot=shot-beach.png
