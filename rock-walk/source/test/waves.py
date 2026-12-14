import json,sys
for f in sys.argv[1:]:
  d=json.load(open(f)); rs=sorted(d['reqs'],key=lambda r:r['t0'])
  # phase boundaries from phases spanMs cumulative is not stored; infer: phase starts where a 'go' happens -> use big idle gaps >800ms as boundaries
  segs=[[]]; end=-1
  for r in rs:
    if end>0 and r['t0']-end>800: segs.append([])
    segs[-1].append(r); end=max(end,r['t1'])
  print(f)
  for s in segs:
    t0=s[0]['t0']; t1=max(r['t1'] for r in s)
    waves=[];e=-1
    for r in s:
      if r['t0']>e+1: waves.append(0)
      waves[-1]+=1; e=max(e,r['t1'])
    small=sum(1 for w in waves if w<=2)
    print(f"  seg start {t0:7.0f} net {t1-t0:6.0f} ms  req {len(s):4d}  waves {len(waves):3d}  waves<=2req {small:3d}  sizes {waves[:14]}")
