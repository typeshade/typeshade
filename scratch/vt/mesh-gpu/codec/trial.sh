#!/bin/sh
# usage: trial.sh <name> <scene> <codec> <decode> [workers] [asset]
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1
a=${6:-coast_rocks_01}
node harness.cjs --name $1 --outdir results/codec-trial --query "asset=$a&mode=lod&k=64&thr=2&duration=5&batch=scene&gapbytes=65536&horizons=300,600,1200,2000&codec=$3&decode=$4&workers=${5:-2}" --srv "--latency 0 --asset $a --scene $2" 2>&1 | grep -v "404\|powerPreference\|^mesh-gpu"
node -e "
const r=JSON.parse(require('fs').readFileSync('results/codec-trial/$1.json','utf8'));const x=r.results;const m=(a)=>{a=a.slice().sort((p,q)=>p-q);return a.length?a[Math.floor(a.length/2)]:0};console.log('$1', x.error||'', 'ff',Math.round(x.firstFrame?.fromScript),'cc',Math.round(x.complete?.fromScript), 'gpu',x.summary?.gpuMs?.median?.toFixed(3),'fb',x.summary?.fallbackPct?.toFixed(1),'cpu',x.summary?.cpuMs?.median?.toFixed(2),'raf',x.summary?.rafMs?.median?.toFixed(2),'init',Math.round(x.decode.initMs),JSON.stringify(x.decode.workerReadyMs),'req',x.decode.requested,'wasted',x.decode.wasted,'recs',x.decode.recs.length,'medDecMs',m(x.decode.recs.map(r=>r.ms)).toFixed(3),'poolRecs',x.decode.poolRecs.length,m(x.decode.poolRecs.map(r=>r.ms)).toFixed(3), r.stop||'')"
