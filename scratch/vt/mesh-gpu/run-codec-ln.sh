#!/bin/sh
# Tile codecs on the static L1 layout, stage 3 and 4: log-normal latency. Usage: run-codec-ln.sh <stage>
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
export OUT=results/codec
MP="horizons=300,600,1200,2000"
case $1 in
  3)
    SEEDS="1 2 3 4" ./run-latency.sh C1-main "batch=scene&gapbytes=65536&$MP&codec=1&decode=main" "--scene L1-c1"
    SEEDS="1 2 3 4" ./run-latency.sh C3-main "batch=scene&gapbytes=65536&$MP&codec=3&decode=main" "--scene L1-c3"
    ;;
  3w)
    SEEDS="1 2 3 4" ./run-latency.sh ${WCFG} "batch=scene&gapbytes=65536&$MP&codec=${WCODEC}&decode=worker&workers=${WN:-2}" "--scene ${WSCENE}"
    ;;
  4)
    SEEDS="1 2" ./run-latency.sh C3-main-g50 "batch=scene&gapbytes=49848&$MP&codec=3&decode=main" "--scene L1-c3" coast_rocks_01
    SEEDS="1 2" ./run-latency.sh C3-main-g50 "batch=scene&gapbytes=46858&$MP&codec=3&decode=main" "--scene L1-c3" coast_rocks_05
    ;;
esac
echo ALLDONE
