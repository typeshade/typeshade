# Share of water pixels whose gets light through a crest, and how much light that adds (REPORT.md 23).
# usage (from scratch/ocean): python tools/wavestat.py <tag>   after errormap variants=p0,wv,xp
import sys
import numpy as np

tag = sys.argv[1]
read = lambda n: np.fromfile(f'results-realgpu/raw/{tag}-{n}.f32', '<f4').reshape(108, 192, 3)
x, w, p = read('xp'), read('wv'), read('p0')
water = x[..., 2] > 500
c = water & (x[..., 1] > 0.5)
print(f'{tag}: water pixels {water.sum()}, gets light through a crest {100 * c.sum() / water.sum():.2f}%')
if c.sum():
    print('  thickness m p10/p50/p90', np.quantile(x[..., 0][c], [0.1, 0.5, 0.9]).round(2))
    print('  wave term / pixel, where it crosses', (w[c].mean(0) / p[c].mean(0)).round(3), ' over all water', (w[water].mean(0) / p[water].mean(0)).round(4))
