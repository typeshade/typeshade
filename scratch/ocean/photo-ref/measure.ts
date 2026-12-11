import { readFileSync, existsSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-ignore: pure-JS JPEG decoder, installed by `bun install` in this directory
import jpeg from 'jpeg-js';

const here = dirname(fileURLToPath(import.meta.url));
const RENDER_HFOV_DEG = 81.4;
const WIDTH_ARG = process.argv.indexOf('--width');
const RENDER_WIDTH = WIDTH_ARG >= 0 ? Number(process.argv[WIDTH_ARG + 1]) : 192;
const PPD = RENDER_WIDTH / RENDER_HFOV_DEG;
const BANDS = ['far', 'mid', 'near'] as const;

export interface Rgb { w: number; h: number; d: Float32Array }
export interface Mask { polygon: [number, number][]; hfovDeg?: number | null; windMs?: number | null; note?: string }

function decodePng(buf: Buffer): Rgb {
  let p = 8, w = 0, h = 0, ct = 2;
  const idat: Buffer[] = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]!; if (data[8] !== 8 || data[12] !== 0) throw new Error('PNG: need 8-bit, non-interlaced'); }
    if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : 0;
  if (!bpp) throw new Error('PNG: need RGB or RGBA');
  const raw = inflateSync(Buffer.concat(idat)), stride = w * bpp, out = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]!, src = y * (stride + 1) + 1;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? out[y * stride + i - bpp]! : 0, b = y ? out[(y - 1) * stride + i]! : 0, c = i >= bpp && y ? out[(y - 1) * stride + i - bpp]! : 0;
      const x = raw[src + i]!;
      let v = x;
      if (f === 1) v = x + a; else if (f === 2) v = x + b; else if (f === 3) v = x + ((a + b) >> 1);
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
      out[y * stride + i] = v & 255;
    }
  }
  const d = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) d[i * 3 + c] = out[i * bpp + c]! / 255;
  return { w, h, d };
}

function decodeJpeg(buf: Buffer): Rgb {
  const j = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true });
  const d = new Float32Array(j.width * j.height * 3);
  for (let i = 0; i < j.width * j.height; i++) for (let c = 0; c < 3; c++) d[i * 3 + c] = j.data[i * 4 + c] / 255;
  return { w: j.width, h: j.height, d };
}

export function load(path: string): Rgb {
  const b = readFileSync(path);
  return b[0] === 0x89 ? decodePng(b) : decodeJpeg(b);
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export function boxResample(src: Rgb, w: number, h: number): Rgb {
  const lin = new Float32Array(src.d.length);
  for (let i = 0; i < lin.length; i++) lin[i] = toLinear(src.d[i]!);
  const out = new Float32Array(w * h * 3), sx = src.w / w, sy = src.h / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = x * sx, x1 = (x + 1) * sx, y0 = y * sy, y1 = (y + 1) * sy;
    const acc = [0, 0, 0];
    let wt = 0;
    for (let yy = Math.floor(y0); yy < Math.min(Math.ceil(y1), src.h); yy++) {
      const wy = Math.min(yy + 1, y1) - Math.max(yy, y0);
      for (let xx = Math.floor(x0); xx < Math.min(Math.ceil(x1), src.w); xx++) {
        const wgt = wy * (Math.min(xx + 1, x1) - Math.max(xx, x0));
        for (let c = 0; c < 3; c++) acc[c]! += lin[(yy * src.w + xx) * 3 + c]! * wgt;
        wt += wgt;
      }
    }
    for (let c = 0; c < 3; c++) out[(y * w + x) * 3 + c] = acc[c]! / wt;
  }
  return { w, h, d: out };
}

export function crop(src: Rgb, x0: number, y0: number, w: number, h: number): Rgb {
  const d = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w * 3; x++) d[y * w * 3 + x] = src.d[((y0 + y) * src.w + x0) * 3 + x]!;
  return { w, h, d };
}

export function toLab(lin: Float32Array, n: number) {
  const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  for (let i = 0; i < n; i++) {
    const r = lin[i * 3]!, g = lin[i * 3 + 1]!, b = lin[i * 3 + 2]!;
    const X = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047, Y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b, Z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
    const fx = f(X), fy = f(Y), fz = f(Z);
    L[i] = 116 * fy - 16; A[i] = 500 * (fx - fy); B[i] = 200 * (fy - fz);
  }
  return { L, A, B };
}

export function inPolygon(poly: [number, number][], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!, [xj, yj] = poly[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
const std = (a: number[]) => { const m = mean(a); return a.length ? Math.sqrt(mean(a.map((v) => (v - m) ** 2))) : NaN; };

function boxBlur(src: Float32Array, w: number, h: number, k: number) {
  if (k <= 1) return src;
  const out = new Float32Array(w * h), r0 = Math.floor(k / 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let yy = Math.max(0, y - r0); yy < Math.min(h, y - r0 + k); yy++) for (let xx = Math.max(0, x - r0); xx < Math.min(w, x - r0 + k); xx++) { s += src[yy * w + xx]!; n++; }
    out[y * w + x] = s / n;
  }
  return out;
}

export interface Row { name: string; band: string; n: number; [k: string]: number | string }

export function measureImage(name: string, img: Rgb, mask: Mask): Row[] {
  const outW = Math.round((mask.hfovDeg ? mask.hfovDeg * PPD : RENDER_WIDTH)), outH = Math.round((img.h / img.w) * outW);
  const s = boxResample(img, outW, outH), w = s.w, h = s.h, N = w * h;
  const { L, A, B } = toLab(s.d, N);
  const inside = new Uint8Array(N);
  let ymin = h, ymax = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inPolygon(mask.polygon, (x + 0.5) / w, (y + 0.5) / h)) { inside[y * w + x] = 1; ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
  const bandOf = (y: number) => Math.min(2, Math.floor(((y - ymin) / (ymax - ymin + 1)) * 3));
  const C = new Float32Array(N);
  for (let i = 0; i < N; i++) C[i] = Math.hypot(A[i]!, B[i]!);

  const waterL = [] as number[];
  for (let i = 0; i < N; i++) if (inside[i]) waterL.push(L[i]!);
  waterL.sort((a, b) => a - b);
  const medL = waterL[Math.floor(waterL.length / 2)] ?? 0;
  const foam = new Uint8Array(N);
  for (let i = 0; i < N; i++) foam[i] = inside[i] && L[i]! >= Math.max(70, medL + 25) && C[i]! <= 25 ? 1 : 0;

  const gradAt = (blur: Float32Array, k: number) => {
    const g = new Float32Array(N).fill(NaN);
    for (let y = k; y < h - k; y++) for (let x = k; x < w - k; x++) {
      const i = y * w + x;
      if (!(inside[i] && inside[i - k] && inside[i + k] && inside[i - k * w] && inside[i + k * w])) continue;
      g[i] = Math.hypot((blur[i + k]! - blur[i - k]!) / 2, (blur[i + k * w]! - blur[i - k * w]!) / 2);
    }
    return g;
  };
  const scales = [1, 2, 4];
  const grads = scales.map((k) => gradAt(boxBlur(L, w, h, k), k));

  const rows: Row[] = [];
  for (const band of [...BANDS.keys(), 3]) {
    const sel = (i: number) => inside[i] && (band === 3 || bandOf(Math.floor(i / w)) === band);
    const idx: number[] = [];
    for (let i = 0; i < N; i++) if (sel(i)) idx.push(i);
    const row: Row = { name, band: band === 3 ? 'all' : BANDS[band]!, n: idx.length, size: `${w}x${h}`, fov: mask.hfovDeg ? 'set' : 'assumed' };
    if (idx.length < 200) { rows.push(row); continue; }
    const l = idx.map((i) => L[i]!), a = idx.map((i) => A[i]!), b = idx.map((i) => B[i]!), c = idx.map((i) => C[i]!);
    Object.assign(row, { L: mean(l), a: mean(a), b: mean(b), C: mean(c), sdL: std(l), sdC: std(c), sdAB: Math.sqrt(std(a) ** 2 + std(b) ** 2), hue: (Math.atan2(mean(b), mean(a)) * 180) / Math.PI });
    scales.forEach((k, si) => {
      const g = idx.map((i) => grads[si]![i]!).filter((v) => !Number.isNaN(v));
      row[`g${k}`] = mean(g);
    });
    row.g1g4 = (row.g1 as number) / (row.g4 as number);
    const gRel = (row.g1 as number) / (row.sdL as number);
    row.g1rel = gRel;
    const fi = idx.filter((i) => foam[i]);
    row.foamFrac = fi.length / idx.length;
    if (fi.length >= 8) {
      const fl = fi.map((i) => L[i]!);
      row.foamL = mean(fl); row.foamSdL = std(fl);
      const edge = new Uint8Array(N);
      let perim = 0;
      for (const i of fi) {
        for (const o of [-1, 1, -w, w]) if (inside[i + o] && !foam[i + o]) { perim++; edge[i] = 1; edge[i + o] = 1; }
      }
      const ge = grads[0]!;
      const eg: number[] = [];
      for (let i = 0; i < N; i++) if (edge[i] && sel(i) && !Number.isNaN(ge[i]!)) eg.push(ge[i]!);
      row.edgeGrad = mean(eg);
      row.perimArea = perim / fi.length;
      const label = new Int32Array(N);
      let comp = 0, isoSum = 0, areaSum = 0;
      for (const s0 of fi) {
        if (label[s0]) continue;
        comp++;
        const stack = [s0]; label[s0] = comp;
        let area = 0, per = 0;
        while (stack.length) {
          const i = stack.pop()!; area++;
          for (const o of [-1, 1, -w, w]) {
            const j = i + o;
            if (!inside[j]) continue;
            if (!foam[j]) per++;
            else if (!label[j]) { label[j] = comp; stack.push(j); }
          }
        }
        if (area >= 6) { isoSum += (per / (2 * Math.sqrt(Math.PI * area))) * area; areaSum += area; }
      }
      row.isoRatio = areaSum ? isoSum / areaSum : NaN;
    }
    rows.push(row);
  }
  return rows;
}

const COLS = ['L', 'a', 'b', 'C', 'sdL', 'sdAB', 'g1', 'g2', 'g4', 'g1g4', 'g1rel', 'foamFrac', 'foamL', 'foamSdL', 'edgeGrad', 'perimArea', 'isoRatio'];
export function table(rows: Row[]) {
  const f = (v: unknown) => (typeof v === 'number' ? (Number.isInteger(v) ? String(v) : Number.isFinite(v) ? (Math.abs(v) < 1 && v !== 0 ? v.toFixed(3) : v.toFixed(2)) : 'n/a') : v === undefined ? '' : String(v));
  const head = ['name', 'band', 'n', 'fov', ...COLS];
  return [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${head.map((k) => f(r[k])).join(' | ')} |`)].join('\n');
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const rows: Row[] = [];
  const run = (name: string, img: Rgb, maskPath: string) => {
    const mask = JSON.parse(readFileSync(maskPath, 'utf8')) as Mask;
    rows.push(...measureImage(name, img, mask));
  };
  if (args.includes('--photos') || args.length === 0) {
    const dir = join(here, 'masks');
    for (const f of existsSync(dir) ? (await import('node:fs')).readdirSync(dir).sort() : []) {
      if (!f.endsWith('.json') || f.startsWith('render-') || f.startsWith('sheet-') || f.startsWith('still-')) continue;
      const stem = basename(f, '.json');
      run(stem, load(join(here, 'img', `${stem}.jpg`)), join(dir, f));
    }
  }
  const sheet = args.indexOf('--sheet');
  if (sheet >= 0) {
    const png = args[sheet + 1]!;
    const rowsY = JSON.parse(readFileSync(join(here, 'masks', 'sheet-layout.json'), 'utf8')) as { tile: { w: number; h: number }; cols: Record<string, number>; rows: Record<string, number> };
    const big = load(png);
    for (const [rn, y] of Object.entries(rowsY.rows)) for (const [cn, x] of Object.entries(rowsY.cols)) {
      const t = rowsY.tile;
      const img = crop(big, x, y, t.w, t.h);
      run(`render-${rn}-${cn}`, img, join(here, 'masks', `render-${rn}.json`));
    }
  }
  const stills = args.indexOf('--stills');
  if (stills >= 0) {
    const dir = args[stills + 1]!;
    for (const k of ['A', 'B', 'C', 'D']) run(`still-${k}`, load(join(dir, `still-6-before-${k}.png`)), join(here, 'masks', `still-${k}.json`));
  }
  const one = args.indexOf('--png');
  if (one >= 0) run(basename(args[one + 1]!), load(args[one + 1]!), args[one + 2]!);
  console.log(table(rows));
}
