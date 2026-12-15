#!/bin/sh
# Step 2 matrix (one browser at a time). Priority: A3, A1, C, A2, B, kick.
cd "$(dirname "$0")"
./run-latency.sh bundle8 "batch=bundle&bundlen=8" ""
./run-latency.sh range0 "batch=range&gap=0" ""
./run-latency.sh range1 "batch=range&gap=1" ""
./run-latency.sh h1-f12 "inflight=12" ""
./run-latency.sh h2-f6 "inflight=6" "--protocol h2"
./run-latency.sh h2-f12 "inflight=12" "--protocol h2"
./run-latency.sh h2-f24 "inflight=24" "--protocol h2"
./run-latency.sh group4 "batch=group&group=4" ""
./run-latency.sh hz1200 "horizon=1200" ""
./run-latency.sh hz2000 "horizon=2000" ""
./run-latency.sh mp "horizons=300,600,1200,2000" ""
./run-latency.sh kick "kick=1" ""
echo ALLDONE
