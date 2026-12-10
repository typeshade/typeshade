// CPU check of src/pt-rough.shade.ts (a port of its three functions): the visible facet sampler
// against brute-force Gaussian slopes weighted by the area they show, and the Smith term.
// Optional argument: the GPU result file of the errormap mode part=rough, compared with the same.
import { readFileSync } from 'node:fs';

const phi = (x: number) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
export function erfcc(x: number) {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const y = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? y : 2 - y;
}
const Phi = (x: number) => 0.5 * erfcc(-x / Math.SQRT2);

let state = 12345;
const unit = () => { state = (Math.imul(state, 0x2c9277b5) + 0xac564b05) >>> 0; const w = Math.imul(((state >>> ((state >>> 28) + 4)) ^ state) >>> 0, 0x108ef2d9) >>> 0; return ((((w >>> 22) ^ w) >>> 8) + 0.5) / 16777216; };
const gauss = () => Math.sqrt(-2 * Math.log(unit())) * Math.cos(2 * Math.PI * unit());

// v = (along, across, normal) components of the direction to the viewer.
export function sampleSlope(v: number[], dev: number[]) {
  const vz = Math.max(v[2]!, 1e-3);
  const ax = v[0]! * dev[0]!, ay = v[1]! * dev[1]!, c = Math.hypot(ax, ay);
  const ux = c > 1e-9 ? ax / c : 1, uy = c > 1e-9 ? ay / c : 0;
  const h = vz / Math.max(c, 1e-7);
  const target = unit() * (Phi(h) + phi(h) / h);
  let lo = -6, hi = Math.min(h, 6);
  for (let i = 0; i < 22; i++) {
    const mid = 0.5 * (lo + hi);
    if (Phi(mid) + phi(mid) / h < target) lo = mid; else hi = mid;
  }
  const t = 0.5 * (lo + hi), w = gauss();
  return [dev[0]! * (ux * t - uy * w), dev[1]! * (uy * t + ux * w)];
}

export function smithLambda(w: number[], dev: number[]) {
  const c = Math.hypot(w[0]! * dev[0]!, w[1]! * dev[1]!);
  const h = Math.max(Math.abs(w[2]!), 1e-3) / Math.max(c, 1e-7);
  return Math.max(phi(h) / h - 0.5 * erfcc(h / Math.SQRT2), 0);
}

export const CASES = [
  { name: 'normal incidence', angle: 0, azimuth: 0 },
  { name: '60 deg along', angle: 60, azimuth: 0 },
  { name: '80 deg, azimuth 40 deg', angle: 80, azimuth: 40 },
  { name: '88 deg across', angle: 88, azimuth: 90 },
];
// The sub-grid variances of wind 10 m/s as opticsFor gives them are read from the GPU file when
// there is one; these are round values of the same size.
export const DEFAULT_VARIANCE = [0.016, 0.012];

export const viewOf = (angle: number, azimuth: number) => {
  const a = (angle * Math.PI) / 180, b = (azimuth * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)];
};

export function brute(v: number[], dev: number[], n: number) {
  let sw = 0; const s = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const a = dev[0]! * gauss(), b = dev[1]! * gauss();
    const w = Math.max(v[2]! - v[0]! * a - v[1]! * b, 0);
    sw += w; s[0]! += w * a; s[1]! += w * b; s[2]! += w * a * a; s[3]! += w * b * b;
  }
  return { moments: s.map((x) => x / sw), onePlusLambda: sw / n / v[2]! };
}

if (import.meta.main) {
  const gpuFile = process.argv[2];
  const gpu = gpuFile ? JSON.parse(readFileSync(gpuFile, 'utf8')) as { variance: number[]; cases: { moments: number[]; lambda: number }[] } : undefined;
  const variance = gpu?.variance ?? DEFAULT_VARIANCE;
  const dev = variance.map(Math.sqrt);
  const N = 4_000_000;
  console.log(`slope variance along/across ${variance.map((x) => x.toFixed(5)).join(' / ')}; ${N} samples per estimate`);
  console.log('case | mean slope along, across, mean square along, across: brute force | sampler | GPU; 1+Lambda: brute | formula | GPU');
  let worst = 0;
  CASES.forEach((c, k) => {
    const v = viewOf(c.angle, c.azimuth);
    const b = brute(v, dev, N);
    const s = [0, 0, 0, 0];
    for (let i = 0; i < N; i++) { const [a, bb] = sampleSlope(v, dev); s[0]! += a!; s[1]! += bb!; s[2]! += a! * a!; s[3]! += bb! * bb!; }
    const m = s.map((x) => x / N);
    const scale = [dev[0]!, dev[1]!, variance[0]!, variance[1]!];
    const g = gpu?.cases[k];
    for (let i = 0; i < 4; i++) worst = Math.max(worst, Math.abs(m[i]! - b.moments[i]!) / scale[i]!, g ? Math.abs(g.moments[i]! - b.moments[i]!) / scale[i]! : 0);
    const f = (x: number[]) => x.map((y) => y.toFixed(5)).join(' ');
    console.log(`${c.name} | ${f(b.moments)} | ${f(m)} | ${g ? f(g.moments) : '-'}; ${b.onePlusLambda.toFixed(4)} | ${(1 + smithLambda(v, dev)).toFixed(4)} | ${g ? (1 + g.lambda).toFixed(4) : '-'}`);
  });
  console.log(`largest moment difference, in units of the deviation (means) or variance (squares): ${worst.toFixed(4)} ${worst < 0.02 ? 'ok' : 'FAIL'}`);
  if (worst >= 0.02) process.exitCode = 1;
}
