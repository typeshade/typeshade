# Foam cover and depth under the surf mask of the shore metrics (REPORT.md section 24).
# usage (from scratch/ocean): python tools/foamcheck.py   after the terms runs 24tS1..3 and the stills 24-1S1..3
import json,numpy as np
from PIL import Image, ImageDraw
W,H=1920,1080
for s in '123':
    m=json.load(open(f'photo-ref/shore-tmp/sheet-8-shore-V{s}.json'))['regions']['surf']
    im=Image.new('1',(W,H),0); d=ImageDraw.Draw(im)
    for p in m: d.polygon([(x*W,y*H) for x,y in p],fill=1)
    r=np.array(im)
    info=np.fromfile(f'results-realgpu/raw/term-24tS{s}-34.f32','<f4').reshape(H,W,4)
    w=r&(info[...,0]>=0)
    c=info[...,1][w]; depth=info[...,2][w]
    png=np.array(Image.open(f'results-realgpu/still-24-1S{s}.png').convert('RGB').resize((192,108),Image.BOX),float)/255
    lin=np.where(png<=0.04045,png/12.92,((png+0.055)/1.055)**2.4)
    Y=lin@[0.2126,0.7152,0.0722]; L=116*np.cbrt(Y)-16
    small=np.array(im.resize((192,108)))
    print(f'S{s}: surf region water share {w.sum()/r.sum():.2f}, depth p10/p50/p90 {np.quantile(depth,[.1,.5,.9]).round(2)}, mean foam cover {c.mean():.3f}, share cover>0.5 {(c>0.5).mean():.3f}, cover>0.2 {(c>0.2).mean():.3f}, L>=72 at 192 px {(L[small]>=72).mean():.3f}')
# S2: the band of the surf lines in this render, which the mask of sheet-8 does not cover.
im=Image.new('1',(W,H),0); ImageDraw.Draw(im).polygon([(0,0.455*H),(W,0.455*H),(W,0.54*H),(0,0.54*H)],fill=1)
r=np.array(im); info=np.fromfile('results-realgpu/raw/term-24tS2-34.f32','<f4').reshape(H,W,4)
w=r&(info[...,0]>=0)
print(f'S2 surf-line band y 0.455..0.54: water share {w.sum()/r.sum():.2f}, depth p10/p50/p90 {np.quantile(info[...,2][w],[.1,.5,.9]).round(2)}, mean foam cover {info[...,1][w].mean():.3f}, share cover>0.2 {(info[...,1][w]>0.2).mean():.3f}')
