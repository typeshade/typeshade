#!/bin/sh
# usage (from scratch/ocean): sh tools/ft.sh <scene A-D> <log name> <tag> [extra query ...]
# One browser, low priority, one frame-time run with the camera of tools/still.sh.
s=$1; log=$2; tag=$3; shift 3
case $s in
  A) cam="tx=-484.54 tz=404.84 az=0.9727 el=0.02 r=20 hgt=3 sun=0.5 saz=2.9" ;;
  B) cam="tx=-900 tz=-900 az=4.114 el=0.05 r=20 hgt=3 sun=0.5 saz=2.9" ;;
  C) cam="tx=-900 tz=-900 az=4.114 el=0.05 r=20 hgt=3 sun=1 saz=2.9" ;;
  D) cam="tx=-900 tz=-900 az=4.114 el=0.0 r=20 hgt=2 sun=0.08 saz=-2.169" ;;
esac
mkdir -p results-realgpu/logs
powershell -NoProfile -ExecutionPolicy Bypass -File tools/runlow.ps1 "results-realgpu/logs/$log.log" run.ts frametime cache=scene-$s tag=$tag $cam chl=0.2 post=taa budgetms=8 duty=0.7 "$@"
code=$?
grep -h '\[pageerror\]\|"error"\|stop rule\|\[page\] census:\|\[page\] frametime\|\[page\] skip\|\[page\] submit\|\[page\] host\|\[page\] submission\|\[page\] floor\|\[page\] frames' "results-realgpu/logs/$log.log" | cut -c1-700
echo "exit $code"
