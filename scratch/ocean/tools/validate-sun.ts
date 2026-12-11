import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const res = join(dirname(fileURLToPath(import.meta.url)), '..', 'results-realgpu');
const raw = join(res, 'raw');
const f32 = (name: string) => { const b = readFileSync(join(raw, name)); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); };
const CH = ['R', 'G', 'B'];
const lines: string[] = [];
const say = (s: string) => { lines.push(s); console.log(s); };

function tone(v: number, c: number, exposure: number, white: number[]) {
  const x = (v / white[c]!) * exposure;
  const t = Math.min(Math.max((x * (x * 2.51 + 0.03)) / (x * (x * 2.43 + 0.59) + 0.14), 0), 1);
  return 255 * (t <= 0.0031308 ? t * 12.92 : 1.055 * t ** (1 / 2.4) - 0.055);
}

const pairs = process.argv.slice(2).map((s) => s.split(':') as [string, string]);
for (const [oldTag, newTag] of pairs) {
  const meta = JSON.parse(readFileSync(join(raw, `${newTag}-ref-stats.json`), 'utf8')).stats;
  const { W, H, exposure, O } = meta;
  const aux = f32(`${oldTag}-aux.f32`), lost = f32(`${oldTag}-lost.f32`);
  const valid: number[] = [];
  for (let i = 0; i < W * H; i++) if (aux[i * 8] === 1 && aux[i * 8 + 1]! <= 8000 && aux[i * 8 + 2]! >= 0 && aux[i * 8 + 2] !== 3 && lost[i * 2]! + lost[i * 2 + 1]! <= 0.005) valid.push(i);
  const N = valid.length;
  const dfEqual = ['A', 'B'].map((k) => {
    const a = f32(`${oldTag}-ref${k}-df.f32`), b = f32(`${newTag}-ref${k}-df.f32`);
    let worst = 0;
    for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i]! - b[i]!));
    return worst;
  });
  say(`== scene ${oldTag} (old, sunwiden 1) against ${newTag} (sunwiden ${meta.sunWiden}); ${N} water-valid pixels; max |disc-free old - new| seed 1 / 2: ${dfEqual.map((x) => x.toExponential(2)).join(' / ')}`);
  for (const [sfx, label] of [['', 'full'], ['-gf', 'glitter-free']] as const) {
    const o = ['A', 'B'].map((k) => f32(`${oldTag}-ref${k}${sfx}.f32`));
    const n = ['A', 'B'].map((k) => f32(`${newTag}-ref${k}${sfx}.f32`));
    for (let c = 0; c < 3; c++) {
      let so = 0, sn = 0, vo = 0, vn = 0, d = 0, d2 = 0, po = 0, pn = 0;
      for (const i of valid) {
        const j = i * 3 + c;
        const mo = 0.5 * (o[0]![j]! + o[1]![j]!), mn = 0.5 * (n[0]![j]! + n[1]![j]!);
        so += mo; sn += mn; d += mn - mo; d2 += (mn - mo) ** 2;
        vo += (o[0]![j]! - o[1]![j]!) ** 2; vn += (n[0]![j]! - n[1]![j]!) ** 2;
        po += Math.abs(tone(o[0]![j]!, c, exposure, O.white) - tone(o[1]![j]!, c, exposure, O.white));
        pn += Math.abs(tone(n[0]![j]!, c, exposure, O.white) - tone(n[1]![j]!, c, exposure, O.white));
      }
      so /= N; sn /= N; d /= N;
      const seOld = Math.sqrt(vo / 4) / N, seNew = Math.sqrt(vn / 4) / N;
      const seUnpaired = Math.hypot(seOld, seNew);
      const sePaired = Math.sqrt(Math.max(d2 / N - d * d, 0) / N);
      say(`  ${label.padEnd(12)} ${CH[c]}: mean old ${so.toExponential(4)} new ${sn.toExponential(4)} diff ${(100 * d / so).toFixed(2)}% | SE unpaired ${(100 * seUnpaired / so).toFixed(2)}% z ${(d / seUnpaired).toFixed(2)} | SE paired ${(100 * sePaired / so).toFixed(2)}% z ${(d / sePaired).toFixed(2)} | pixel noise rms linear old ${Math.sqrt(vo / N).toExponential(3)} new ${Math.sqrt(vn / N).toExponential(3)} (x${Math.sqrt(vo / vn).toFixed(2)}) | pixel |A-B| 8-bit old ${(po / N).toFixed(2)} new ${(pn / N).toFixed(2)}`);
    }
  }
}
for (const tag of [...new Set(pairs.flat())]) {
  const meta = JSON.parse(readFileSync(join(raw, `${tag}-ref-stats.json`), 'utf8')).stats;
  const { W, H, exposure, O } = meta;
  const aux = f32(`${tag}-aux.f32`), lost = f32(`${tag}-lost.f32`);
  const ok = (i: number) => aux[i * 8] === 1 && aux[i * 8 + 1]! <= 8000 && aux[i * 8 + 2]! >= 0 && aux[i * 8 + 2] !== 3 && lost[i * 2]! + lost[i * 2 + 1]! <= 0.005;
  const A = f32(`${tag}-refA.f32`), B = f32(`${tag}-refB.f32`);
  const noise = [0, 0, 0];
  let blocks = 0;
  for (let by = 0; by + 8 <= H; by += 8) for (let bx = 0; bx + 8 <= W; bx += 8) {
    const px: number[] = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) px.push((by + y) * W + bx + x);
    if (!px.every(ok)) continue;
    blocks++;
    for (let c = 0; c < 3; c++) {
      const mean = (img: Float32Array) => px.reduce((s, i) => s + img[i * 3 + c]!, 0) / 64;
      noise[c]! += Math.abs(tone(mean(A), c, exposure, O.white) - tone(mean(B), c, exposure, O.white));
    }
  }
  say(`block noise ${tag} (8x8, mean |A-B|, 8-bit, ${blocks} blocks): ${noise.map((v) => (v / blocks).toFixed(2)).join(' / ')}`);
}
writeFileSync(join(res, process.env.OUT ?? 'validate-sun.txt'), lines.join('\n') + '\n');
