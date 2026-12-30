# Mean linear radiance of each term of the water in the shallow and the deep zone of the shore
# metrics, and in their surf zone (REPORT.md section 24). The zones are those of tools/shorestat.ts;
# foam pixels (L* >= 72 and C* <= 25 in the still) are left out of shallow and deep.
# usage (from scratch/ocean): python tools/shoreterms.py <S1|S2|S3> <tag> <still png>
#   after tools/still.sh <S> <log> <tag> terms=29,31,32,33,34
import json, sys
import numpy as np
from PIL import Image, ImageDraw

scene, tag, png = sys.argv[1:4]
mask = json.load(open(f'photo-ref/shore-tmp/sheet-8-shore-V{scene[1]}.json'))['regions']
W, H = 1920, 1080

def region(polys):
    m = Image.new('1', (W, H), 0)
    d = ImageDraw.Draw(m)
    for p in polys:
        d.polygon([(x * W, y * H) for x, y in p], fill=1)
    return np.array(m)

term = lambda n: np.fromfile(f'results-realgpu/raw/term-{tag}-{n}.f32', '<f4').reshape(H, W, 4)
total, bed, sky, sun, info = (term(n) for n in (29, 31, 32, 33, 34))
water = info[..., 0] >= 0
rgb = np.array(Image.open(png).convert('RGB'), float) / 255
lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
Y = lin @ [0.2126, 0.7152, 0.0722]
Lstar = np.where(Y > 0.008856, 116 * np.cbrt(Y) - 16, 903.3 * Y)
for zone in ['shallow', 'deep']:
    m = region(mask[zone]) & (Lstar < 72)
    w = m & water
    mean = lambda a, sel=w: '/'.join(f'{v:.4f}' for v in a[sel][:, :3].mean(0))
    rest = total[..., :3] - bed[..., :3] - sky[..., :3] - sun[..., :3]
    print(f'{scene} {zone}: pixels {m.sum()}, water {w.sum() / max(m.sum(), 1):.2f}, path m p50 {np.median(info[..., 0][w]):.2f}, depth m p50 {np.median(info[..., 2][w]):.2f}, foam cover {info[..., 1][w].mean():.3f}')
    print(f'    total {mean(total, m)} | bed {mean(bed)} | reflection {mean(sky)} | sun {mean(sun)} | water body and foam {mean(rest)}')
