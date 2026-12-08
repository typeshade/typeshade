import { readFileSync } from 'node:fs';
import { compile } from '../../src/compiler/ts/compile.ts';
import { compileModuleJs } from '../../src/core/cpu-codegen.ts';
import { compileModule } from '../../src/core/oracle.ts';
import { DEFAULTS, N, paramsFor } from './settings.ts';
import * as ref from './reference.ts';

const out = JSON.parse(readFileSync(new URL('./out/layer1.json', import.meta.url), 'utf8'));
const dec = (s: string) => {
  const b = Buffer.from(s, 'base64');
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
const gpuH0 = dec(out.h0), gpuSpec = dec(out.spec), gpuDisp = dec(out.disp);
const TIME = 1.7;
const stat = (name: string, a: ArrayLike<number>, b: ArrayLike<number>, n = a.length) => {
  let maxAbs = 0, maxRef = 0, sumSq = 0, sumRef = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(a[i]! - b[i]!);
    maxAbs = Math.max(maxAbs, d); maxRef = Math.max(maxRef, Math.abs(b[i]!));
    sumSq += d * d; sumRef += b[i]! * b[i]!;
  }
  console.log(`${name}: max|diff| ${maxAbs.toExponential(2)}, max|ref| ${maxRef.toExponential(2)}, relRMS ${Math.sqrt(sumSq / Math.max(sumRef, 1e-300)).toExponential(2)}`);
};

// 1. spectrum: GPU h0 (cascade 0) vs the f64 TS reference
const refH0 = ref.h0Buffer(DEFAULTS, 0);
stat('h0   GPU vs TS f64 (cascade 0)', gpuH0, refH0, N * N * 4);

// 2. evolve + 2D FFT: GPU spec (cascade 0) vs the f64 TS reference
const refSpec = ref.evolveReference(refH0, 0, TIME);
ref.fft2d(refSpec);
const gpuSpec0 = gpuSpec.subarray(0, 4 * N * N * 2);
stat('FFT  GPU vs TS f64, 4 fields (cascade 0)', gpuSpec0, refSpec);
for (let f = 0; f < 4; f++)
  stat(`  field ${f}`, gpuSpec0.subarray(f * N * N * 2, (f + 1) * N * N * 2), refSpec.subarray(f * N * N * 2, (f + 1) * N * N * 2));

// 3. resolved height: GPU disp.y vs reference height field (sign (-1)^(x+y))
const refHeight = new Float64Array(N * N), gpuHeight = new Float64Array(N * N);
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  refHeight[y * N + x] = refSpec[(y * N + x) * 2]! * (((x + y) & 1) ? -1 : 1);
  gpuHeight[y * N + x] = gpuDisp[(y * N + x) * 4 + 1]!;
}
stat('height GPU(rgba16float) vs TS f64', gpuHeight, refHeight);
let s2 = 0; for (const v of refHeight) s2 += v * v;
{
  // analytic: the variance of a band is the integral of S(w) dw over the band (the spread integrates to 1)
  const S = (w: number) => { const u = DEFAULTS.wind, F = DEFAULTS.fetch, G = 9.81;
    const a = 0.076 * ((u * u) / (F * G)) ** 0.22, wp = 22 * ((G * G) / (u * F)) ** (1 / 3);
    const sg = w <= wp ? 0.07 : 0.09, r = Math.exp(-((w - wp) ** 2) / (2 * sg * sg * wp * wp));
    return ((a * G * G) / w ** 5) * Math.exp(-1.25 * (wp / w) ** 4) * 3.3 ** r; };
  const w0 = Math.sqrt(9.81 * 1e-3), w1 = Math.sqrt(9.81 * 1.5); let m0 = 0; const steps = 200000;
  for (let i = 0; i < steps; i++) { const w = w0 + ((i + 0.5) * (w1 - w0)) / steps; m0 += S(w) * ((w1 - w0) / steps); }
  console.log(`analytic band variance int S dw = ${m0.toFixed(4)} m^2 (RMS ${Math.sqrt(m0).toFixed(4)} m, Hs ${(4 * Math.sqrt(m0)).toFixed(3)} m); one realisation above`);
}
console.log(`height RMS (ref) ${Math.sqrt(s2 / (N * N)).toFixed(4)} m  => Hs ~ ${(4 * Math.sqrt(s2 / (N * N))).toFixed(3)} m for cascade 0 (k < 1.5)`);

// 4. CPU oracle (compileModule, f32) and generated JS (compileModuleJs) on the same module
const src = readFileSync(new URL('./src/sim.shade.ts', import.meta.url), 'utf8');
const r = compile(src, { fileName: 'sim.shade.ts' });
for (const [name, make] of [['oracle', compileModule], ['codegen', compileModuleJs]] as const) {
  const t0 = performance.now();
  const m = make(r.module, { precision: 'f32' });
  m.setBinding('P', paramsFor(DEFAULTS, TIME, 1 / 60) as never);
  const h0 = Array.from({ length: 3 * N * N }, () => [0, 0, 0, 0]);
  const spec = Array.from({ length: 3 * 4 * N * N }, () => [0, 0]);
  m.setBinding('h0', h0); m.setBinding('spec', spec);
  const rep0 = m.dispatch('initSpectrum', [N / 8, N / 8, 1]);
  const t1 = performance.now();
  stat(`h0   ${name} vs GPU`, h0.slice(0, N * N).flat(), gpuH0, N * N * 4);
  m.dispatch('evolve', [N / 8, N / 8, 1]);
  const t2 = performance.now();
  m.dispatch('fftRows', [N, 4, 1]);
  m.dispatch('fftColumns', [N, 4, 1]);
  const t3 = performance.now();
  const flat = spec.slice(0, 4 * N * N).flat();
  stat(`FFT  ${name} vs GPU spec`, flat, gpuSpec0);
  stat(`FFT  ${name} vs TS f64`, flat, refSpec);
  console.log(`  ${name} time: init ${(t1 - t0).toFixed(0)} ms, evolve ${(t2 - t1).toFixed(0)} ms, fft ${(t3 - t2).toFixed(0)} ms; report ${JSON.stringify(rep0).slice(0, 120)}`);
}
