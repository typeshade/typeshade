// Shore metrics of the photo set of branch claude/ocean-photo-ref and L*, chroma and hue of the shallow and the deep zone, for
// stills of S1 to S3 and for the four photos that show both zones (REPORT.md section 23).
// Needs photo-ref/shore-tmp/ with shore.ts, measure.ts, the masks and the photos of the branch
// claude/ocean-photo-ref. usage (from scratch/ocean): bun tools/shorestat.ts <S1|S2|S3|photos> [png]
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shoreMetrics } from '../photo-ref/shore-tmp/shore.ts';
import { boxResample, inPolygon, load, toLab } from '../photo-ref/shore-tmp/measure.ts';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'photo-ref', 'shore-tmp');
const PHOTOS = ['S01-spilling-swash-sand', 'S03-plunging-curl-green', 'S15-drone-pastel-swash', 'S17-turquoise-plunge-lowcam'];

function zones(img: ReturnType<typeof load>, mask: any) {
  const w = 192, h = Math.round((img.h / img.w) * w);
  const { L, A, B } = toLab(boxResample(img, w, h).d, w * h);
  return ['shallow', 'deep'].map((zone) => {
    let n = 0, l = 0, a = 0, b = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!(mask.regions[zone] ?? []).some((p: [number, number][]) => inPolygon(p, (x + 0.5) / w, (y + 0.5) / h))) continue;
      if (L[i]! >= 72 && Math.hypot(A[i]!, B[i]!) <= 25) continue;
      n++; l += L[i]!; a += A[i]!; b += B[i]!;
    }
    if (n < 100) return `${zone} n/a`;
    const hue = ((Math.atan2(b / n, a / n) * 180) / Math.PI + 360) % 360;
    return `${zone} L ${(l / n).toFixed(1)} C ${Math.hypot(a / n, b / n).toFixed(1)} h ${hue.toFixed(0)}`;
  }).join(' | ');
}

const show = (name: string, path: string, maskName: string) => {
  const img = load(path), mask = JSON.parse(readFileSync(join(dir, `${maskName}.json`), 'utf8'));
  const m = shoreMetrics(name, img, mask);
  const f = (v?: number) => (v === undefined ? 'n/a' : v.toFixed(3));
  console.log(`${name}: foamCov ${f(m.foamCov)} edgeRel ${f(m.edgeRel)} dL ${f(m.dL)} da ${f(m.da)} db ${f(m.db)} wbWidth ${f(m.wbWidth)} | ${zones(img, mask)}`);
};

const [which = 'photos', png] = process.argv.slice(2);
if (which === 'photos') for (const p of PHOTOS) show(p, join(dir, 'img', `${p}.jpg`), p);
else show(png!.replace(/.*[\\/]/, ''), png!, `sheet-8-shore-${which.replace('S', 'V')}`);
