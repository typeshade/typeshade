#!/bin/sh
# Seeds 3 and 4 for the three close combined configurations.
cd "$(dirname "$0")"
export SEEDS="3 4"
./run-latency.sh D-b8-mp "batch=bundle&bundlen=8&horizons=300,600,1200,2000" ""
./run-latency.sh D-b8-h2f12-mp "batch=bundle&bundlen=8&inflight=12&horizons=300,600,1200,2000" "--protocol h2"
./run-latency.sh D-h2f24-mp "inflight=24&horizons=300,600,1200,2000" "--protocol h2"
echo ALLDONE
