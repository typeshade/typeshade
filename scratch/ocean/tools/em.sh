#!/bin/sh
# usage (from scratch/ocean): sh tools/em.sh <scene A-D> <tag> [extra query ...]
# Present variants at the reference resolution, cameras of REPORT.md 17.4, for errortable.ts.
s=$1; tag=$2; shift 2
case $s in
  A) cam="tx=-484.54 tz=404.84 az=0.9727 el=0.02 r=20 hgt=3 sun=0.5 saz=2.9" ;;
  B) cam="tx=-900 tz=-900 az=4.114 el=0.05 r=20 hgt=3 sun=0.5 saz=2.9" ;;
  C) cam="tx=-900 tz=-900 az=4.114 el=0.05 r=20 hgt=3 sun=1.0 saz=2.9" ;;
  D) cam="tx=-900 tz=-900 az=4.114 el=0.0 r=20 hgt=2 sun=0.08 saz=-2.169" ;;
  S1) s=A; cam="tx=-458.9 tz=422.3 az=-0.598 el=0.12 r=40 hgt=5 sun=0.5 saz=2.9" ;;
  S2) s=A; cam="tx=-455 tz=425 az=-2.17 el=0.16 r=75 hgt=5 sun=0.5 saz=2.9" ;;
  S3) s=A; cam="tx=-436 tz=438 az=-0.598 el=0.3 r=18 hgt=2 sun=0.5 saz=2.9" ;;
esac
mkdir -p results-realgpu/logs results-realgpu/raw
powershell -NoProfile -ExecutionPolicy Bypass -File tools/runlow.ps1 "results-realgpu/logs/em-$tag.log" run.ts errormap cache=scene-$s usemap=0 w=192 h=108 $cam chl=0.2 exp=4 part=pre maxsec=60 tag=$tag budgetms=7 duty=0.7 "$@"
code=$?
grep -h '\[pageerror\]\|"error"\|stop rule\|\[page\] census:\|\[page\] errormap' "results-realgpu/logs/em-$tag.log" | cut -c1-500
echo "exit $code"
