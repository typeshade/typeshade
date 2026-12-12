
### coast_rocks_01 (0 ms latency)

| Metric | C0 main (committed runs) | C0 main (rerun) | C0 worker 2 | C1 deflate, main | C1 deflate, worker 2 | C3 Draco, main | C3 Draco, worker 2 | C3 Draco, worker 4 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Seeds | 0ms | 0ms | 0ms | 0ms | 0ms | 0ms | 0ms | 0ms |
| Fallback % | 2.0 | 2.1 | 2.5 | 3.0 | 2.8 | 2.4 | 2.6 | 2.5 |
| Longest fallback ms | 19 | 12 | 30 | 47 | 42 | 48 | 48 | 24 |
| Fetched MB | 54.5 | 54.4 | 54.3 | 50.7 | 50.9 | 43.4 | 43.6 | 43.6 |
| Never drawn MB | 18.2 | 18.1 | 18.0 | 17.0 | 17.2 | 14.3 | 14.4 | 14.4 |
| Cut complete s | 0.71 | 0.97 | 0.73 | 0.75 | 0.78 | 0.85 | 0.80 | 0.72 |
| MB to cut complete | 1.68 | 1.68 | 1.68 | 1.59 | 1.59 | 1.58 | 1.58 | 1.58 |
| Requests to cut complete | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 |
| First frame s | 0.66 | 0.92 | 0.68 | 0.69 | 0.72 | 0.68 | 0.73 | 0.68 |
| Bytes to first frame | 1682130 | 1682130 | 1682130 | 1586402 | 1586402 | 1575862 | 1575862 | 1575862 |
| Requests (path) | 1438 | 1434 | 1450 | 1431 | 1430 | 1391 | 1408 | 1386 |
| Requests per s | 71.9 | 71.7 | 72.5 | 71.5 | 71.5 | 69.5 | 70.4 | 69.3 |
| Aborted | 0 | 0 | 0 | 3 | 0 | 0 | 1 | 1 |
| Spans per frame | 0.43 | 0.43 | 0.43 | 0.44 | 0.43 | 0.46 | 0.42 | 0.42 |
| Tiles per request | 2.4 | 2.4 | 2.4 | 2.4 | 2.4 | 2.5 | 2.4 | 2.5 |
| Wanted bytes / span bytes % | 82.8 | 83.0 | 83.2 | 82.5 | 82.5 | 81.5 | 81.4 | 81.1 |
| GPU ms median | 0.160 | 0.160 | 0.160 | 0.158 | 0.160 | 0.153 | 0.159 | 0.159 |
| GPU ms p95 | 0.272 | 0.271 | 0.271 | 0.274 | 0.271 | 0.268 | 0.269 | 0.268 |
| GPU ms max | 0.310 | 0.309 | 0.308 | 0.313 | 0.307 | 0.307 | 0.309 | 0.306 |
| Frame CPU ms median | 0.70 | 0.60 | 0.60 | 0.70 | 0.70 | 0.70 | 0.70 | 0.60 |
| Frame CPU ms p95 | 1.50 | 1.60 | 1.40 | 1.60 | 1.40 | 6.60 | 1.40 | 1.40 |
| rAF interval ms median | 6.0 | 6.0 | 6.0 | 6.0 | 6.0 | 6.0 | 6.0 | 6.0 |
| rAF interval ms p95 | 6.1 | 6.1 | 6.1 | 6.1 | 6.1 | 12.0 | 6.1 | 6.1 |
| rAF interval ms max | 30 | 18 | 24 | 24 | 24 | 24 | 23 | 23 |
| Frames in path | 3343 | 3343 | 3346 | 3278 | 3340 | 3005 | 3347 | 3336 |
| Tiles uploaded (run) | 3954 | 3950 | 3941 | 3925 | 3935 | 3921 | 3936 | 3940 |
| Sync decode on main: mean ms per tile | - | 0.095 | - | 0.095 | - | 0.758 | - | - |
| Sync decode on main: p95 ms per tile (0.1 ms timer) | - | 0.20 | - | 0.20 | - | 1.30 | - | - |
| Sync decode on main: ms per MB of payload | - | 7.7 | - | 7.6 | - | 76.9 | - | - |
| Sync decode on main: total ms (run) | - | 377 | - | 373 | - | 2974 | - | - |
| Async stage (inflate on main or worker): mean ms per tile | - | - | 0.061 | 3.171 | 1.427 | 0.714 | 0.759 | 0.790 |
| Async stage: p95 ms per tile | - | - | 0.20 | 9.70 | 2.60 | 1.20 | 1.40 | 1.40 |
| Async stage: round trip, mean ms (submit to result) | - | - | 0.61 | 3.17 | 1.93 | 0.71 | 1.57 | 1.42 |
| Async stage: ms per MB of payload | - | - | 5.0 | 280.0 | 126.1 | 72.4 | 78.2 | 81.4 |
| Main-thread decode busy per frame: mean ms (sync decode + handlers) | - | 0.108 | 0.001 | 0.110 | 0.003 | 0.955 | 0.003 | 0.002 |
| Main-thread decode busy per frame: p95 ms | - | 0.60 | 0.00 | 0.50 | 0.00 | 5.50 | 0.00 | 0.00 |
| Main-thread decode busy per frame: max ms | - | 3.5 | 0.2 | 3.1 | 0.2 | 7.2 | 0.2 | 0.4 |
| Uploads per frame (mean) | 1.16 | 1.16 | 1.16 | 1.18 | 1.16 | 1.28 | 1.16 | 1.16 |
| Decoder init ms (workers: all ready; main: Draco) | - | 0 | 19 | 1 | 17 | 17 | 34 | 43 |
| Boot request ms | - | 5 | 6 | 27 | 10 | 6 | 10 | 16 |
| Decodes requested / dropped unused (worker or inflate) | - / - | 0 / 0 | 4105 / 164 | 4112 / 177 | 4118 / 175 | 0 / 0 | 4088 / 144 | 4097 / 157 |
| Tiles ever drawn | 2570 | 2565 | 2558 | 2548 | 2552 | 2559 | 2561 | 2560 |
| Evictions (run) | 201 | 197 | 188 | 172 | 182 | 179 | 194 | 198 |
| Pool slots | 3753 | 3753 | 3753 | 3753 | 3753 | 3742 | 3742 | 3742 |
| GPU pool bytes (vertex + index buffers) MB | 268.4 | 268.4 | 268.4 | 268.4 | 268.4 | 268.4 | 268.4 | 268.4 |
| GPU memory wrapped buffers peak MB (all buffers) | 276.7 | 276.7 | 276.7 | 276.7 | 276.7 | 276.7 | 276.7 | 276.7 |
| nvidia-smi peak MB | 1619 | 1617 | 1619 | 1619 | 1619 | 1619 | 1619 | 1619 |
| CPU: tile payload held by the loader MB | - | 52.0 | 51.9 | 48.3 | 48.4 | 41.3 | 41.3 | 41.4 |
| CPU: JS heap used MB at path end | - | 73.8 | 78.7 | 74.7 | 67.8 | 59.6 | 65.2 | 65.3 |
| Largest GPU submission ms (10 ms rule) | 0.310 | 0.309 | 0.308 | 0.313 | 0.307 | 0.307 | 0.309 | 0.306 |
| Stopped by the 10 ms rule | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

### coast_rocks_05 (0 ms latency)

| Metric | C0 main (committed runs) | C0 main (rerun) | C0 worker 2 | C1 deflate, main | C1 deflate, worker 2 | C3 Draco, main | C3 Draco, worker 2 | C3 Draco, worker 4 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Seeds | 0ms | 0ms | 0ms | 0ms | 0ms | 0ms | 0ms | 0ms |
| Fallback % | 0.9 | 0.9 | 1.2 | 1.4 | 1.3 | 1.1 | 1.3 | 1.2 |
| Longest fallback ms | 24 | 24 | 42 | 59 | 36 | 36 | 47 | 24 |
| Fetched MB | 70.3 | 70.3 | 70.4 | 65.8 | 65.7 | 53.6 | 53.7 | 53.6 |
| Never drawn MB | 15.0 | 15.0 | 15.1 | 14.3 | 14.1 | 11.7 | 11.8 | 11.7 |
| Cut complete s | 0.71 | 0.74 | 0.72 | 0.77 | 0.72 | 0.85 | 0.77 | 0.80 |
| MB to cut complete | 1.70 | 1.70 | 1.70 | 1.59 | 1.59 | 1.43 | 1.43 | 1.43 |
| Requests to cut complete | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 |
| First frame s | 0.66 | 0.69 | 0.67 | 0.70 | 0.67 | 0.68 | 0.71 | 0.76 |
| Bytes to first frame | 1701683 | 1701683 | 1701683 | 1586044 | 1586044 | 1431304 | 1431304 | 1431304 |
| Requests (path) | 1198 | 1208 | 1202 | 1183 | 1186 | 1121 | 1165 | 1154 |
| Requests per s | 59.9 | 60.4 | 60.1 | 59.1 | 59.3 | 56.0 | 58.2 | 57.7 |
| Aborted | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Spans per frame | 0.36 | 0.36 | 0.36 | 0.37 | 0.36 | 0.41 | 0.35 | 0.35 |
| Tiles per request | 3.1 | 3.1 | 3.1 | 3.1 | 3.1 | 3.2 | 3.1 | 3.2 |
| Wanted bytes / span bytes % | 86.2 | 86.2 | 86.3 | 85.5 | 85.6 | 83.9 | 84.0 | 84.1 |
| GPU ms median | 0.570 | 0.550 | 0.520 | 0.515 | 0.522 | 0.433 | 0.527 | 0.530 |
| GPU ms p95 | 1.055 | 1.053 | 1.053 | 1.045 | 1.053 | 1.057 | 1.057 | 1.055 |
| GPU ms max | 1.226 | 1.126 | 1.249 | 1.242 | 1.219 | 1.236 | 1.301 | 1.293 |
| Frame CPU ms median | 0.90 | 0.90 | 0.90 | 0.90 | 0.90 | 0.90 | 0.90 | 0.90 |
| Frame CPU ms p95 | 2.20 | 2.20 | 2.00 | 2.30 | 2.00 | 8.00 | 2.00 | 1.90 |
| rAF interval ms median | 6.0 | 6.0 | 6.0 | 6.0 | 6.0 | 6.0 | 6.0 | 6.0 |
| rAF interval ms p95 | 6.1 | 6.1 | 6.1 | 11.1 | 6.1 | 12.0 | 6.1 | 6.1 |
| rAF interval ms max | 28 | 24 | 24 | 27 | 24 | 24 | 30 | 28 |
| Frames in path | 3312 | 3319 | 3316 | 3182 | 3309 | 2762 | 3324 | 3310 |
| Tiles uploaded (run) | 4169 | 4166 | 4158 | 4160 | 4160 | 4114 | 4160 | 4165 |
| Sync decode on main: mean ms per tile | - | 0.112 | - | 0.112 | - | 0.943 | - | - |
| Sync decode on main: p95 ms per tile (0.1 ms timer) | - | 0.20 | - | 0.20 | - | 1.40 | - | - |
| Sync decode on main: ms per MB of payload | - | 7.1 | - | 7.1 | - | 79.6 | - | - |
| Sync decode on main: total ms (run) | - | 468 | - | 467 | - | 3880 | - | - |
| Async stage (inflate on main or worker): mean ms per tile | - | - | 0.067 | 4.103 | 1.622 | 0.881 | 0.930 | 1.006 |
| Async stage: p95 ms per tile | - | - | 0.20 | 10.50 | 2.70 | 1.30 | 1.40 | 1.50 |
| Async stage: round trip, mean ms (submit to result) | - | - | 0.71 | 4.10 | 2.35 | 0.88 | 2.25 | 2.04 |
| Async stage: ms per MB of payload | - | - | 4.3 | 281.0 | 111.0 | 74.4 | 78.9 | 85.3 |
| Main-thread decode busy per frame: mean ms (sync decode + handlers) | - | 0.136 | 0.002 | 0.144 | 0.003 | 1.369 | 0.002 | 0.002 |
| Main-thread decode busy per frame: p95 ms | - | 0.80 | 0.00 | 0.80 | 0.00 | 6.50 | 0.00 | 0.00 |
| Main-thread decode busy per frame: max ms | - | 3.6 | 0.2 | 3.2 | 0.2 | 7.8 | 0.1 | 0.3 |
| Uploads per frame (mean) | 1.24 | 1.24 | 1.23 | 1.29 | 1.24 | 1.47 | 1.23 | 1.24 |
| Decoder init ms (workers: all ready; main: Draco) | - | 0 | 18 | 1 | 19 | 16 | 35 | 45 |
| Boot request ms | - | 5 | 10 | 5 | 11 | 5 | 6 | 16 |
| Decodes requested / dropped unused (worker or inflate) | - / - | 0 / 0 | 4230 / 72 | 4244 / 84 | 4233 / 73 | 0 / 0 | 4230 / 70 | 4234 / 69 |
| Tiles ever drawn | 3275 | 3277 | 3274 | 3272 | 3275 | 3272 | 3272 | 3279 |
| Evictions (run) | 423 | 420 | 412 | 414 | 414 | 391 | 437 | 442 |
| Pool slots | 3746 | 3746 | 3746 | 3746 | 3746 | 3723 | 3723 | 3723 |
| GPU pool bytes (vertex + index buffers) MB | 268.4 | 268.4 | 268.4 | 268.4 | 268.4 | 268.4 | 268.4 | 268.4 |
| GPU memory wrapped buffers peak MB (all buffers) | 276.7 | 276.7 | 276.7 | 276.7 | 276.7 | 276.7 | 276.7 | 276.7 |
| nvidia-smi peak MB | 1619 | 1619 | 1619 | 1619 | 1619 | 1620 | 1620 | 1620 |
| CPU: tile payload held by the loader MB | - | 68.9 | 69.0 | 64.5 | 64.4 | 52.3 | 52.3 | 52.2 |
| CPU: JS heap used MB at path end | - | 88.2 | 87.4 | 80.1 | 84.4 | 73.7 | 64.9 | 70.8 |
| Largest GPU submission ms (10 ms rule) | 1.226 | 1.126 | 1.249 | 1.242 | 1.219 | 1.236 | 1.301 | 1.293 |
| Stopped by the 10 ms rule | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
