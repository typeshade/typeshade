# The present path against the reference by term and by the height of the surface (REPORT.md 24).
# Reflection: present `cr` (sky times mean Fresnel) against the reflection branch of the reference
# (only=1, tools/refrefl.sh) without the sun disc. Rest: present `p1` minus `cr` against the
# glitter-free reference minus its reflection branch. Linear radiance, sums over the pixels of a bin.
# usage (from scratch/ocean): python tools/reflterm.py <present suffix>   after em.sh variants=p0,p1,cr,xp
import sys
import numpy as np

tag = sys.argv[1]
edges = [-9, -0.15, 0, 0.15, 0.3, 9]
names = ['total', 'reflection', 'rest']
sums = {}
for scene in 'ABCD':
    raw = lambda n: np.fromfile(f'results-realgpu/raw/{n}.f32', '<f4').astype(np.float64)
    pres = lambda n: raw(f'{scene}{tag}-{n}').reshape(108, 192, 3)
    ref = lambda n: 0.5 * (raw(f'{scene}{n}-refA-gf') + raw(f'{scene}{n}-refB-gf')).reshape(108, 192, 3)
    x, p1, cr = pres('xp'), pres('p1'), pres('cr')
    full, refl = ref('sg'), ref('rf')
    aux = raw(f'{scene}sg-aux').reshape(108, 192, 8)
    valid = (x[..., 2] > 500) & (aux[..., 0] == 1)
    lift = x[..., 2] - 1000
    pairs = {'total': (p1, full), 'reflection': (cr, refl), 'rest': (p1 - cr, full - refl)}
    for i in range(len(edges) - 1):
        m = valid & (lift >= edges[i]) & (lift < edges[i + 1])
        for name, (a, b) in pairs.items():
            for key in (scene, 'all'):
                s = sums.setdefault((key, name, i), [0, 0.0, 0.0])
                s[0] += int(m.sum()); s[1] = s[1] + a[m].sum(0); s[2] = s[2] + b[m].sum(0)
for key in ['A', 'B', 'C', 'D', 'all']:
    for name in names:
        cells, shares = [], []
        for i in range(len(edges) - 1):
            n, a, b = sums[(key, name, i)]
            cells.append(f'{n}: ' + ('/'.join(f'{v:.2f}' for v in a / np.maximum(b, 1e-9)) if n > 50 else '-'))
            if name != 'total' and n > 50:
                t = sums[(key, 'total', i)]
                shares.append('/'.join(f'{v:+.3f}' for v in (a - b) / t[2]))
        print(f'{key:3} {name:10} ' + ' | '.join(cells))
        if shares:
            print(f'{key:3} {name:10} excess / reference total: ' + ' | '.join(shares))
print('bins of lift (m):', edges)
