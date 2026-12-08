// Plain TypeScript, f64: the same spectrum and the same FFT as `src/sim.shade.ts`.
import { DEFAULTS, N, PATCH, K_EDGES, paramsFor, type OceanSettings } from './settings.ts';

const PI = Math.PI;
const G = 9.81;
const hash32 = (x: number): number => {
  const a = Math.imul(x ^ (x >>> 16), 0x85ebca77) >>> 0;
  const b = Math.imul(a ^ (a >>> 13), 0xc2b2ae3d) >>> 0;
  return (b ^ (b >>> 16)) >>> 0;
};
const unit = (h: number): number => ((h >>> 8) + 0.5) * 5.9604644775390625e-8;
const gaussianPair = (seed: number): [number, number] => {
  const u1 = unit(hash32(seed));
  const u2 = unit(hash32((seed ^ 0x9e3779b9) >>> 0));
  const r = Math.sqrt(-2 * Math.log(u1));
  return [r * Math.cos(2 * PI * u2), r * Math.sin(2 * PI * u2)];
};

export function jonswap(s: OceanSettings, c: number, kx: number, kz: number) {
  const kl = Math.hypot(kx, kz);
  if (kl < K_EDGES[c]! || kl >= K_EDGES[c + 1]! || kl < 1e-5) return 0;
  const w = Math.sqrt(G * kl);
  const u = s.wind;
  const alpha = 0.076 * ((u * u) / (s.fetch * G)) ** 0.22;
  const wp = 22 * ((G * G) / (u * s.fetch)) ** (1 / 3);
  const sigma = w <= wp ? 0.07 : 0.09;
  const r = Math.exp(-((w - wp) ** 2) / (2 * sigma * sigma * wp * wp));
  const sw = ((alpha * G * G) / w ** 5) * Math.exp(-1.25 * (wp / w) ** 4) * 3.3 ** r;
  const theta = Math.atan2(kz, kx) - s.windAngle;
  const ct = Math.cos(theta * 0.5);
  const spread = (4 / (3 * PI)) * ct ** 4;
  const dk = (2 * PI) / PATCH[c]!;
  return 0.5 * Math.sqrt(sw * spread * ((0.5 * G) / w / kl)) * dk;
}

export function kvec(c: number, x: number, y: number): [number, number] {
  const dk = (2 * PI) / PATCH[c]!;
  return [(x - 128) * dk, (y - 128) * dk];
}

export function h0At(s: OceanSettings, c: number, x: number, y: number): [number, number] {
  const seed = ((c * N + y) * N + x + 1) >>> 0;
  const [gx, gy] = gaussianPair(seed);
  const [kx, kz] = kvec(c, x, y);
  const a = jonswap(s, c, kx, kz);
  return [gx * a, gy * a];
}

/** h0 as the shader stores it: (h0(k), conj(h0(-k))) per texel, for one cascade. */
export function h0Buffer(s: OceanSettings, c: number): Float64Array {
  const out = new Float64Array(N * N * 4);
  for (let y = 1; y < N; y++)
    for (let x = 1; x < N; x++) {
      const a = h0At(s, c, x, y);
      const b = h0At(s, c, N - x, N - y);
      out.set([a[0], a[1], b[0], -b[1]], (y * N + x) * 4);
    }
  return out;
}

/** The four packed spectra after `evolve`, for one cascade: 4 fields, N*N complex each. */
export function evolveReference(h0: Float64Array, c: number, time: number): Float64Array {
  const out = new Float64Array(4 * N * N * 2);
  const timesI = (a: [number, number]): [number, number] => [-a[1], a[0]];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      const [kx, kz] = kvec(c, x, y);
      const kl = Math.max(Math.hypot(kx, kz), 1e-5);
      const ph = Math.sqrt(G * kl) * time;
      const e: [number, number] = [Math.cos(ph), Math.sin(ph)];
      const m = (a: number, b: number, p: number, q: number): [number, number] => [a * p - b * q, a * q + b * p];
      const t1 = m(h0[i]!, h0[i + 1]!, e[0], e[1]);
      const t2 = m(h0[i + 2]!, h0[i + 3]!, e[0], -e[1]);
      const hk: [number, number] = [t1[0] + t2[0], t1[1] + t2[1]];
      const nx = kx / kl, nz = kz / kl;
      const ih = timesI(hk);
      const sDx: [number, number] = [ih[0] * -nx, ih[1] * -nx];
      const sDz: [number, number] = [ih[0] * -nz, ih[1] * -nz];
      const sSx: [number, number] = [ih[0] * kx, ih[1] * kx];
      const sSz: [number, number] = [ih[0] * kz, ih[1] * kz];
      const sDxx: [number, number] = [hk[0] * kx * nx, hk[1] * kx * nx];
      const sDzz: [number, number] = [hk[0] * kz * nz, hk[1] * kz * nz];
      const sDxz: [number, number] = [hk[0] * kx * nz, hk[1] * kx * nz];
      const pack = (a: [number, number], b: [number, number]): [number, number] => {
        const ib = timesI(b);
        return [a[0] + ib[0], a[1] + ib[1]];
      };
      const f = [pack(hk, sDx), pack(sDz, sSx), pack(sSz, sDxx), pack(sDzz, sDxz)];
      f.forEach((v, fi) => out.set(v, (fi * N * N + y * N + x) * 2));
    }
  return out;
}

/** In-place radix-2 inverse FFT (positive exponent, no scale) of one strided line, in f64. */
export function fftLine(a: Float64Array, base: number, stride: number): void {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    let r = 0;
    for (let b = 0; b < 8; b++) r |= ((i >> b) & 1) << (7 - b);
    re[r] = a[(base + i * stride) * 2]!;
    im[r] = a[(base + i * stride) * 2 + 1]!;
  }
  for (let half = 1; half < N; half *= 2)
    for (let j = 0; j < N / 2; j++) {
      const pos = j % half;
      const i0 = Math.floor(j / half) * half * 2 + pos;
      const i1 = i0 + half;
      const ang = (PI * pos) / half;
      const wr = Math.cos(ang), wi = Math.sin(ang);
      const br = re[i1]! * wr - im[i1]! * wi, bi = re[i1]! * wi + im[i1]! * wr;
      re[i1] = re[i0]! - br; im[i1] = im[i0]! - bi;
      re[i0] = re[i0]! + br; im[i0] = im[i0]! + bi;
    }
  for (let i = 0; i < N; i++) {
    a[(base + i * stride) * 2] = re[i]!;
    a[(base + i * stride) * 2 + 1] = im[i]!;
  }
}

export function fft2d(spec: Float64Array): void {
  for (let f = 0; f < 4; f++) {
    for (let y = 0; y < N; y++) fftLine(spec, f * N * N + y * N, 1);
    for (let x = 0; x < N; x++) fftLine(spec, f * N * N + x, N);
  }
}

export { DEFAULTS, paramsFor };
