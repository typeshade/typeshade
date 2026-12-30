#!/bin/sh
# Tile-range bundling matrix (one browser at a time).
cd "$(dirname "$0")"
MP="horizons=300,600,1200,2000"
SEEDS="1 2 3 4" ./run-latency.sh T512-mp "batch=tiles&tilebytes=524288&$MP" ""
SEEDS="1 2 3 4" ./run-latency.sh T128-mp "batch=tiles&tilebytes=131072&$MP" ""
SEEDS="1 2" ./run-latency.sh T512-h600 "batch=tiles&tilebytes=524288" ""
echo ALLDONE
