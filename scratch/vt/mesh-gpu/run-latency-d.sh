#!/bin/sh
# Step 2 tuning of A3 and step D (combined).
cd "$(dirname "$0")"
./run-latency.sh bundle4 "batch=bundle&bundlen=4" ""
./run-latency.sh bundle16 "batch=bundle&bundlen=16" ""
./run-latency.sh D-b8-mp "batch=bundle&bundlen=8&horizons=300,600,1200,2000" ""
./run-latency.sh D-b8-hz1200 "batch=bundle&bundlen=8&horizon=1200" ""
./run-latency.sh D-b8-h2f12-mp "batch=bundle&bundlen=8&inflight=12&horizons=300,600,1200,2000" "--protocol h2"
./run-latency.sh D-h2f24-mp "inflight=24&horizons=300,600,1200,2000" "--protocol h2"
echo ALLDONE
