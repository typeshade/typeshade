# Present over reference (linear radiance) in bins of the height of a pixel on its wave, to see
# whether crests miss light (REPORT.md section 23). usage: python tools/liftbins.py <suffix>
import sys
import numpy as np

tag = sys.argv[1]
edges = [-9, -0.15, 0, 0.15, 0.3, 9]
total = {}
for scene in 'ABCD':
    raw = lambda n: np.fromfile(f'results-realgpu/raw/{n}.f32', '<f4')
    x = raw(f'{scene}{tag}-xp').reshape(108, 192, 3)
    p = raw(f'{scene}{tag}-p0').reshape(108, 192, 3)
    ref = 0.5 * (raw(f'{scene}sg-refA') + raw(f'{scene}sg-refB')).reshape(108, 192, 3)
    aux = raw(f'{scene}sg-aux').reshape(108, 192, 8)
    valid = (x[..., 2] > 500) & (aux[..., 0] == 1)
    lift = x[..., 2] - 1000
    cells = []
    for i in range(len(edges) - 1):
        m = valid & (lift >= edges[i]) & (lift < edges[i + 1])
        cells.append((int(m.sum()), p[m].sum(0), ref[m].sum(0)))
        t = total.setdefault(i, [0, 0, 0])
        t[0] += cells[-1][0]; t[1] = t[1] + cells[-1][1]; t[2] = t[2] + cells[-1][2]
    print(scene, ' | '.join(f'{n}: ' + ('/'.join(f'{v:.2f}' for v in a / np.maximum(b, 1e-9)) if n > 50 else '-') for n, a, b in cells))
print('all', ' | '.join(f'{total[i][0]}: ' + '/'.join(f'{v:.2f}' for v in total[i][1] / total[i][2]) for i in sorted(total)))
print('bins of lift:', edges)
