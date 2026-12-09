import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const res = join(dirname(fileURLToPath(import.meta.url)), '..', 'results-realgpu');
const raw = join(res, 'raw');
const f32 = (name: string) => { const b = readFileSync(join(raw, name)); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); };
const lines: string[] = [];
const say = (s: string) => { lines.push(s); console.log(s); };

for (const scene of process.argv.slice(2)) {
  const meta = JSON.parse(readFileSync(join(raw, `${scene}-stats.json`), 'utf8')).stats;
  const { W, H, exposure, O } = meta;
  const aux = f32(`${scene}-aux.f32`), lost = f32(`${scene}-lost.f32`);
  const ok = (i: number) => aux[i * 8] === 1 && aux[i * 8 + 1]! <= 8000 && aux[i * 8 + 2]! >= 0 && aux[i * 8 + 2] !== 3 && lost[i * 2]! + lost[i * 2 + 1]! <= 0.005;
  const mean2 = (a: Float32Array, b: Float32Array) => a.map((v, i) => 0.5 * (v + b[i]!));
  const total = mean2(f32(`${scene}-refA-gf.f32`), f32(`${scene}-refB-gf.f32`));
  const refl = mean2(f32(`${scene}r-refA-gf.f32`), f32(`${scene}r-refB-gf.f32`));
  const water = total.map((v, i) => v - refl[i]!);
  const pr = f32(`${scene}d-cr.f32`), pw = f32(`${scene}d-cw.f32`), p0 = f32(`${scene}d-p0.f32`), old = f32(`${scene}-p0.f32`);
  const tone = (v: number, c: number) => {
    const x = (v / O.white[c]) * exposure;
    const t = Math.min(Math.max((x * (x * 2.51 + 0.03)) / (x * (x * 2.43 + 0.59) + 0.14), 0), 1);
    return 255 * (t <= 0.0031308 ? t * 12.92 : 1.055 * t ** (1 / 2.4) - 0.055);
  };
  const valid: number[] = [];
  for (let i = 0; i < W * H; i++) if (ok(i)) valid.push(i);
  const meanOf = (img: Float32Array, c: number, set: number[]) => set.reduce((s, i) => s + img[i * 3 + c]!, 0) / set.length;
  const sorted = [...valid].sort((a, b) => aux[a * 8 + 1]! - aux[b * 8 + 1]!);
  const third = Math.floor(sorted.length / 3);
  const groups: [string, number[]][] = [['all', valid], ['near third', sorted.slice(0, third)], ['middle third', sorted.slice(third, 2 * third)], ['far third', sorted.slice(2 * third)]];
  say(`== scene ${scene}: linear radiance, present / glitter-free reference (ratio), ${valid.length} water-valid pixels`);
  for (const [label, set] of groups) {
    const dist = set.reduce((s, i) => s + aux[i * 8 + 1]!, 0) / set.length;
    const row = [0, 1, 2].map((c) => {
      const rr = meanOf(refl, c, set), rw = meanOf(water, c, set), r = meanOf(pr, c, set), w = meanOf(pw, c, set);
      return `${'RGB'[c]}: refl ${r.toExponential(2)}/${rr.toExponential(2)} (${(r / rr).toFixed(2)}) water ${w.toExponential(2)}/${rw.toExponential(2)} (${(w / rw).toFixed(2)}) refl share of ref ${(rr / (rr + rw)).toFixed(2)}`;
    });
    say(`  ${label.padEnd(13)} mean distance ${dist.toFixed(0)} m | ${row.join(' | ')}`);
  }
  if (existsSync(join(raw, `${scene}d-cn.f32`))) {
    const cn = f32(`${scene}d-cn.f32`), cf = f32(`${scene}d-cf.f32`);
    for (const [label, set] of groups) {
      const ratio = (img: Float32Array) => [0, 1, 2].map((c) => (meanOf(img, c, set) / meanOf(refl, c, set)).toFixed(2)).join(' / ');
      say(`  reflection ratio R/G/B, ${label.padEnd(13)} as shipped ${ratio(pr)} ; no sky-lookup offset ${ratio(cn)} ; no offset and no nv floor ${ratio(cf)}`);
    }
  }
  const signed = (img: Float32Array) => [0, 1, 2].map((c) => (valid.reduce((s, i) => s + tone(img[i * 3 + c]!, c) - tone(total[i * 3 + c]!, c), 0) / valid.length).toFixed(2)).join(' / ');
  say(`  pixel signed mean, 8-bit, present - glitter-free reference: p0 of section 13 ${signed(old)}; p0 now (off-screen guard) ${signed(p0)}`);
  let moved = 0;
  for (let i = 0; i < W * H * 3; i++) if (Math.abs(old[i]! - p0[i]!) > 1e-6) moved++;
  say(`  pixels-channels that the off-screen guard changed: ${moved} of ${W * H * 3}`);
}
writeFileSync(join(res, 'components.txt'), lines.join('\n') + '\n');
