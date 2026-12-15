#!/bin/sh
# Scene layout (COG-style, static files): scene archive + Range spans, no server bundling. One browser at a time.
cd "$(dirname "$0")"
MP="horizons=300,600,1200,2000"
SEEDS="1 2 3 4" ./run-latency.sh S-L1-g0 "batch=scene&gapbytes=0&$MP" "--scene L1"
SEEDS="1 2 3 4" ./run-latency.sh S-L1-g64 "batch=scene&gapbytes=65536&$MP" "--scene L1"
SEEDS="1 2 3 4" ./run-latency.sh S-L2-g0 "batch=scene&gapbytes=0&$MP" "--scene L2"
SEEDS="1 2 3 4" ./run-latency.sh S-L2-g64 "batch=scene&gapbytes=65536&$MP" "--scene L2"
SEEDS="1 2" ./run-latency.sh S-L0-g64 "batch=scene&gapbytes=65536&$MP" "--scene L0"
echo ALLDONE
