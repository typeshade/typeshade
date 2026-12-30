#!/bin/sh
# usage (from scratch/ocean): sh tools/refrefl.sh <scene A-D> <tag> [extra query ...]
# The reflection branch alone of the path-traced reference (only=1), with the settings of the
# references <scene>sg of REPORT.md section 17, for tools/reflterm.py (section 24).
s=$1; tag=$2; shift 2
case $s in
  A) cam="tx=-484.54 tz=404.84 az=0.9727 el=0.02 r=20 hgt=3 sun=0.5 saz=2.9" ;;
  B) cam="tx=-900 tz=-900 az=4.114 el=0.05 r=20 hgt=3 sun=0.5 saz=2.9" ;;
  C) cam="tx=-900 tz=-900 az=4.114 el=0.05 r=20 hgt=3 sun=1.0 saz=2.9" ;;
  D) cam="tx=-900 tz=-900 az=4.114 el=0.0 r=20 hgt=2 sun=0.08 saz=-2.169" ;;
esac
mkdir -p results-realgpu/logs results-realgpu/raw
powershell -NoProfile -ExecutionPolicy Bypass -File tools/runlow.ps1 "results-realgpu/logs/rr-$tag.log" run.ts errormap cache=scene-$s usemap=1 w=192 h=108 $cam chl=0.2 exp=4 duty=0.7 part=ref conemix=0 sunwiden=32 rough=1 sunwidenr=8 only=1 tag=$tag budgetms=6 "$@"
code=$?
grep -h '\[pageerror\]\|"error"\|stop rule\|\[page\] census:\|\[page\] errormap' "results-realgpu/logs/rr-$tag.log" | cut -c1-600
echo "exit $code"
