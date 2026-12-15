import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boxResample, crop, inPolygon, load, toLab, type Rgb } from './measure.ts';

const here = dirname(fileURLToPath(import.meta.url));
const WIDTH = 192;
const FOAM_L = 72, FOAM_C = 25;
type Poly = [number, number][];
interface ShoreMask { oblique: boolean; regions: Partial<Record<'surf' | 'shallow' | 'deep' | 'wet' | 'dry', Poly[]>>; note?: string }
export const KEYS = ['foamCov', 'edgeGrad', 'edgeRel', 'dL', 'da', 'db', 'wetDry', 'wbWidth'] as const;
export type Metrics = Partial<Record<(typeof KEYS)[number], number>> & { name: string; nSurf: number; nShallow: number; nDeep: number; nWet: number; nDry: number };

const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;

export function shoreMetrics(name: string, img: Rgb, m: ShoreMask): Metrics {
  const w = WIDTH, h = Math.round((img.h / img.w) * w), N = w * h;
  const s = boxResample(img, w, h);
  const { L, A, B } = toLab(s.d, N);
  const C = new Float32Array(N);
  for (let i = 0; i < N; i++) C[i] = Math.hypot(A[i]!, B[i]!);
  const region = (k: keyof ShoreMask['regions']) => {
    const r = new Uint8Array(N), polys = m.regions[k] ?? [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (polys.some((p) => inPolygon(p, (x + 0.5) / w, (y + 0.5) / h))) r[y * w + x] = 1;
    return r;
  };
  const surf = region('surf'), shallow = region('shallow'), deep = region('deep'), wet = region('wet'), dry = region('dry');
  const count = (r: Uint8Array) => r.reduce((n, v) => n + v, 0);
  const out: Metrics = { name, nSurf: count(surf), nShallow: count(shallow), nDeep: count(deep), nWet: count(wet), nDry: count(dry) };
  const isFoam = (i: number) => L[i]! >= FOAM_L && C[i]! <= FOAM_C;

  if (out.nSurf >= 200) {
    const idx: number[] = [];
    for (let i = 0; i < N; i++) if (surf[i]) idx.push(i);
    const foam = idx.filter(isFoam);
    out.foamCov = foam.length / idx.length;
    const foamSet = new Uint8Array(N);
    for (const i of foam) foamSet[i] = 1;
    const grad = (i: number) => Math.hypot((L[i + 1]! - L[i - 1]!) / 2, (L[i + w]! - L[i - w]!) / 2);
    const edge = new Set<number>();
    for (const i of foam) for (const o of [-1, 1, -w, w]) {
      const j = i + o;
      if (surf[j] && !foamSet[j]) { edge.add(i); edge.add(j); }
    }
    const eg = [...edge].filter((i) => surf[i] && surf[i - 1] && surf[i + 1] && surf[i - w] && surf[i + w]).map(grad);
    const nonFoam = idx.filter((i) => !foamSet[i]);
    if (eg.length >= 20 && nonFoam.length >= 50) {
      out.edgeGrad = mean(eg);
      out.edgeRel = out.edgeGrad / (mean(foam.map((i) => L[i]!)) - mean(nonFoam.map((i) => L[i]!)));
    }
    if (m.oblique && foam.length >= 20) {
      const perCol: number[] = [];
      for (let x = 0; x < w; x++) {
        let inCol = 0, f = 0;
        for (let y = 0; y < h; y++) if (surf[y * w + x]) { inCol++; f += foamSet[y * w + x]!; }
        if (inCol >= 4) perCol.push(f / h);
      }
      perCol.sort((a, b) => a - b);
      out.wbWidth = perCol[Math.floor(perCol.length / 2)];
    }
  }
  const lab = (r: Uint8Array, skipFoam: boolean) => {
    const ids: number[] = [];
    for (let i = 0; i < N; i++) if (r[i] && !(skipFoam && isFoam(i))) ids.push(i);
    return ids.length >= 100 ? { L: mean(ids.map((i) => L[i]!)), a: mean(ids.map((i) => A[i]!)), b: mean(ids.map((i) => B[i]!)) } : null;
  };
  const sh = lab(shallow, true), dp = lab(deep, true);
  if (sh && dp) { out.dL = sh.L - dp.L; out.da = sh.a - dp.a; out.db = sh.b - dp.b; }
  const wt = lab(wet, false), dr = lab(dry, false);
  if (wt && dr) out.wetDry = wt.L / dr.L;
  return out;
}

export function quantile(sorted: number[], q: number) {
  const p = (sorted.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (p - lo);
}

const f = (v: number | undefined, d = 3) => (v === undefined || !Number.isFinite(v) ? 'n/a' : v.toFixed(d));
function fmtRow(m: Metrics) {
  return `| ${m.name} | ${KEYS.map((k) => f(m[k])).join(' | ')} |`;
}
const HEAD = `| name | ${KEYS.join(' | ')} |\n| --- | ${KEYS.map(() => '---').join(' | ')} |`;

if (import.meta.main) {
  const args = process.argv.slice(2);
  const mdir = join(here, 'shore-masks');
  const photos: Metrics[] = [];
  for (const file of readdirSync(mdir).sort()) {
    if (!file.endsWith('.json') || file.startsWith('sheet-')) continue;
    const stem = basename(file, '.json');
    photos.push(shoreMetrics(stem, load(join(here, 'img', 'shore', `${stem}.jpg`)), JSON.parse(readFileSync(join(mdir, file), 'utf8'))));
  }
  console.log('## Photos\n\n' + HEAD + '\n' + photos.map(fmtRow).join('\n'));
  console.log('\n## Region sizes (pixels at 192 px width)\n\n| name | surf | shallow | deep | wet | dry |\n| --- | --- | --- | --- | --- | --- |\n' + photos.map((p) => `| ${p.name} | ${p.nSurf} | ${p.nShallow} | ${p.nDeep} | ${p.nWet} | ${p.nDry} |`).join('\n'));
  const stat = KEYS.map((k) => {
    const v = photos.map((p) => p[k]).filter((x): x is number => x !== undefined && Number.isFinite(x)).sort((a, b) => a - b);
    return { k, n: v.length, med: v.length ? quantile(v, 0.5) : NaN, p10: v.length ? quantile(v, 0.1) : NaN, p90: v.length ? quantile(v, 0.9) : NaN, min: v[0], max: v[v.length - 1] };
  });
  console.log('\n## Baseline (photos)\n\n| metric | n | median | p10 | p90 | min | max |\n| --- | --- | --- | --- | --- | --- | --- |\n' + stat.map((s) => `| ${s.k} | ${s.n} | ${f(s.med)} | ${f(s.p10)} | ${f(s.p90)} | ${f(s.min)} | ${f(s.max)} |`).join('\n'));
  const sheet = args.indexOf('--sheet');
  if (sheet >= 0) {
    const big = load(args[sheet + 1]!);
    const lay = JSON.parse(readFileSync(join(mdir, 'sheet-8-shore-layout.json'), 'utf8')) as { tile: { w: number; h: number }; panels: Record<string, [number, number]> };
    const rows: Metrics[] = [];
    for (const [pn, [x, y]] of Object.entries(lay.panels)) {
      const mp = join(mdir, `sheet-8-shore-${pn.slice(0, 2)}.json`);
      rows.push(shoreMetrics(pn, crop(big, x, y, lay.tile.w, lay.tile.h), JSON.parse(readFileSync(mp, 'utf8'))));
    }
    const out = (v: number | undefined, s: (typeof stat)[number]) => (v === undefined ? 'n/a' : v < s.p10 ? 'below' : v > s.p90 ? 'ABOVE' : 'in');
    console.log('\n## Renders (sheet-8-shore)\n\n' + HEAD + '\n' + rows.map(fmtRow).join('\n'));
    console.log('\n## Renders against photo p10-p90 (below / in / ABOVE / n/a)\n\n' + HEAD + '\n' + rows.map((r) => `| ${r.name} | ${KEYS.map((k, i) => out(r[k], stat[i]!)).join(' | ')} |`).join('\n'));
    console.log('\n## Region sizes (renders)\n\n| name | surf | shallow | deep | wet | dry |\n| --- | --- | --- | --- | --- | --- |\n' + rows.map((p) => `| ${p.name} | ${p.nSurf} | ${p.nShallow} | ${p.nDeep} | ${p.nWet} | ${p.nDry} |`).join('\n'));
  }
}
void existsSync;
