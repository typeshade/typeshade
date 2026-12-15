#!/bin/sh
# Tile bundle by tile count (1 and 2 tiles per request), four poses.
cd "$(dirname "$0")"
MP="horizons=300,600,1200,2000"
SEEDS="1 2" ./run-latency.sh T1-mp "batch=tiles&tilemax=1&$MP" ""
SEEDS="1 2" ./run-latency.sh T2-mp "batch=tiles&tilemax=2&$MP" ""
echo ALLDONE2
