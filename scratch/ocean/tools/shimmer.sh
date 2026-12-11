#!/bin/sh
# usage (from scratch/ocean): sh tools/shimmer.sh <A|C|D|F|S3> <log name> <tag> [extra query ...]
# One browser, low priority, one shimmer run (shimmer.ts) with the camera of tools/still.sh.
s=$1; log=$2; tag=$3; shift 3
case $s in
  A) cam="tx=-484.54 tz=404.84 az=0.9727 el=0.02 r=20 hgt=3 sun=0.5 saz=2.9" ;;
  C) cam="tx=-900 tz=-900 az=4.114 el=0.05 r=20 hgt=3 sun=1 saz=2.9" ;;
  S3) s=A; cam="tx=-436 tz=438 az=-0.598 el=0.3 r=18 hgt=2 sun=0.5 saz=2.9 wet=1" ;;
esac
mkdir -p results-realgpu/logs results-realgpu/raw
powershell -NoProfile -ExecutionPolicy Bypass -File tools/runlow.ps1 "results-realgpu/logs/$log.log" run.ts shimmer cache=scene-$s tag=$tag $cam chl=0.2 budgetms=${BUDGET:-5} duty=0.7 bands=4 "$@"
code=$?
grep -h '\[pageerror\]\|"error"\|stop rule\|\[page\] census:\|\[page\] shimmer\|\[page\] skip' "results-realgpu/logs/$log.log" | cut -c1-600
echo "exit $code"
