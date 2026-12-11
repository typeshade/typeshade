#!/bin/sh
# usage (from scratch/ocean): sh tools/motion.sh <F|S3|C> <log name> <tag> [extra query ...]
# One browser, low priority, one motion run (motion.ts) with the camera of tools/still.sh.
s=$1; log=$2; tag=$3; shift 3
case $s in
  C) s=C; cam="tx=-900 tz=-900 az=4.114 el=0.05 r=20 hgt=3 sun=1 saz=2.9 crop=640,520,960,540" ;;
  S3) s=A; cam="tx=-436 tz=438 az=-0.598 el=0.3 r=18 hgt=2 sun=0.5 saz=2.9 wet=1 crop=640,360,960,540" ;;
  F) s=A; cam="tx=-438.5 tz=445.6 az=-0.598 el=0.55 r=5 hgt=2 sun=0.5 saz=2.9 wet=1 crop=480,270,960,540" ;;
esac
mkdir -p results-realgpu/logs
powershell -NoProfile -ExecutionPolicy Bypass -File tools/runlow.ps1 "results-realgpu/logs/$log.log" run.ts motion cache=scene-$s tag=$tag $cam chl=0.2 budgetms=${BUDGET:-5} duty=0.7 "$@"
code=$?
grep -h '\[pageerror\]\|"error"\|stop rule\|\[page\] census:\|\[page\] motion\|\[page\] shown\|\[page\] lag\|\[page\] sim\|\[page\] at a\|\[page\] in surf' "results-realgpu/logs/$log.log" | cut -c1-600
echo "exit $code"
