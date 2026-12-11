#!/bin/sh
# usage (from scratch/ocean): sh tools/still.sh <scene A-D> <log name> <tag> [extra query ...]
# One browser, low priority, one still run of the present path with the camera of REPORT.md 13.3.
s=$1; log=$2; tag=$3; shift 3
case $s in
  A) cam="tx=-484.54 tz=404.84 az=0.9727 el=0.02 r=20 hgt=3 sun=0.5 saz=2.9" ;;
  B) cam="tx=-900 tz=-900 az=4.114 el=0.05 r=20 hgt=3 sun=0.5 saz=2.9" ;;
  C) cam="tx=-900 tz=-900 az=4.114 el=0.05 r=20 hgt=3 sun=1 saz=2.9" ;;
  D) cam="tx=-900 tz=-900 az=4.114 el=0.0 r=20 hgt=2 sun=0.08 saz=-2.169" ;;
  S1) s=A; cam="tx=-458.9 tz=422.3 az=-0.598 el=0.12 r=40 hgt=5 sun=0.5 saz=2.9 wet=1" ;;
  S2) s=A; cam="tx=-455 tz=425 az=-2.17 el=0.16 r=75 hgt=5 sun=0.5 saz=2.9 wet=1" ;;
  S3) s=A; cam="tx=-436 tz=438 az=-0.598 el=0.3 r=18 hgt=2 sun=0.5 saz=2.9 wet=1" ;;
  F) s=A; cam="tx=-438.5 tz=445.6 az=-0.598 el=0.55 r=5 hgt=2 sun=0.5 saz=2.9 wet=1" ;;
esac
mkdir -p results-realgpu/logs results-realgpu/raw
powershell -NoProfile -ExecutionPolicy Bypass -File tools/runlow.ps1 "results-realgpu/logs/$log.log" run.ts stills cache=scene-$s tag=$tag $cam chl=${CHL:-0.2} budgetms=${BUDGET:-5} duty=0.7 "$@"
code=$?
grep -h '\[pageerror\]\|"error"\|stop rule\|\[page\] census:' "results-realgpu/logs/$log.log" | cut -c1-600
echo "exit $code"
