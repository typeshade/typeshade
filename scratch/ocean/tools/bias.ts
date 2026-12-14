import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const res = join(dirname(fileURLToPath(import.meta.url)), '..', 'results-realgpu');
const raw = join(res, 'raw');
const f32 = (name: string) => { const b = readFileSync(join(raw, name)); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); };
const meta = (tag: string) => JSON.parse(readFileSync(join(raw, `${tag}-ref-stats.json`), 'utf8')).stats;
const CH = ['R', 'G', 'B'];
const lines: string[] = [];
const say = (s: string) => { lines.push(s); console.log(s); };

function values(tag: string, part: 'full' | 'exit' | 'disc-free') {
  const full = f32(`${tag}-refA.f32`), gf = f32(`${tag}-refA-gf.f32`), df = f32(`${tag}-refA-df.f32`);
  return part === 'full' ? full : part === 'exit' ? gf.map((v, j) => v - df[j]!) : df;
}

function pixels(tag: string, tile?: number[]) {
  const { W, H } = meta(tag);
  const aux = f32(`${tag}-aux.f32`), lost = f32(`${tag}-lost.f32`);
  const out: number[] = [];
  for (let i = 0; i < W * H; i++) {
    const x = i % W, y = Math.floor(i / W);
    if (tile && (x < tile[0]! || x >= tile[0]! + tile[2]! || y < tile[1]! || y >= tile[1]! + tile[3]!)) continue;
    if (aux[i * 8] === 1 && aux[i * 8 + 1]! <= 8000 && aux[i * 8 + 2]! >= 0 && aux[i * 8 + 2] !== 3 && lost[i * 2]! + lost[i * 2 + 1]! <= 0.005) out.push(i);
  }
  return out;
}

for (const [plain, wide] of [['biasB1', 'biasB32'], ['biasD1', 'biasD32']] as const) {
  const m1 = meta(plain), m32 = meta(wide);
  say(`== ${plain} (sunwiden ${m1.sunWiden}) against ${wide} (sunwiden ${m32.sunWiden}); one seed each, same seed; samples ${(m1.waves[0].samplesTotal / 1e6).toFixed(0)}M and ${(m32.waves[0].samplesTotal / 1e6).toFixed(0)}M`);
  for (const [label, tile] of [['full frame', undefined], ['tile 84,68,24,16', [84, 68, 24, 16]]] as const) {
    const px = pixels(plain, tile as number[] | undefined);
    say(` ${label}: ${px.length} water-valid pixels`);
    for (const part of ['full', 'exit', 'disc-free'] as const) {
      const a = values(plain, part), b = values(wide, part), base = values(plain, 'full');
      for (let c = 0; c < 3; c++) {
        let x = 0, y = 0, d2 = 0, scale = 0;
        for (const i of px) { const j = i * 3 + c; x += a[j]!; y += b[j]!; d2 += (b[j]! - a[j]!) ** 2; scale += base[j]!; }
        const N = px.length;
        x /= N; y /= N; scale /= N;
        const diff = y - x, se = Math.sqrt(Math.max(d2 / N - diff * diff, 0) / N);
        say(`  ${part.padEnd(9)} ${CH[c]}: unbiased ${x.toExponential(4)} | k32 ${y.toExponential(4)} | k32 - unbiased ${(100 * diff / scale).toFixed(2)}% of the full mean, SE (paired over pixels) ${(100 * se / scale).toFixed(2)}%, z ${se > 0 ? (diff / se).toFixed(2) : 'n/a'}`);
      }
    }
  }
}
writeFileSync(join(res, 'bias-sun.txt'), lines.join('\n') + '\n');
