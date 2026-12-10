import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { TERRAIN, TERRAIN_N } from '../settings.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const source = process.argv[2] ?? join(here, '..', 'results-realgpu', 'terrain.f32');
const raw = readFileSync(source);
const f32 = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
if (f32.length !== TERRAIN_N * TERRAIN_N * 4)
  throw new Error(`${source}: ${f32.length} floats, expected ${TERRAIN_N * TERRAIN_N * 4}`);

const one = new Float32Array(1);
const bits = new Uint32Array(one.buffer);
function half(x: number): number {
  one[0] = x;
  const b = bits[0]!;
  const sign = (b >>> 16) & 0x8000;
  const exp = ((b >>> 23) & 0xff) - 127 + 15;
  let mant = b & 0x7fffff;
  if (((b >>> 23) & 0xff) === 0xff) return sign | 0x7c00 | (mant ? 0x200 : 0);
  if (exp >= 31) return sign | 0x7c00;
  if (exp <= 0) {
    if (exp < -10) return sign;
    mant |= 0x800000;
    const shift = 14 - exp;
    let m = mant >>> shift;
    if ((mant >>> (shift - 1)) & 1) m++;
    return sign | m;
  }
  const m = mant >>> 13;
  const round = (mant >>> 12) & 1;
  let h = sign | (exp << 10) | m;
  if (round) h++;
  return h;
}

const out = new Uint16Array(f32.length);
for (let i = 0; i < f32.length; i++) out[i] = half(f32[i]!);
mkdirSync(join(here, 'dist'), { recursive: true });
writeFileSync(join(here, 'dist', 'terrain.txt'), Buffer.from(out.buffer).toString('base64'));

const cell = TERRAIN.cell;
const at = (wx: number, wz: number) =>
  f32[
    (Math.floor(wz / cell + TERRAIN_N / 2) * TERRAIN_N + Math.floor(wx / cell + TERRAIN_N / 2)) * 4
  ]!;
console.log(`terrain.txt: base64 of ${out.byteLength} bytes`);
console.log(
  `height at scene A target ${at(-484.54, 404.84).toFixed(2)} m, at B to D target ${at(-900, -900).toFixed(2)} m`,
);
