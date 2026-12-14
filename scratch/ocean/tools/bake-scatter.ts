// Bakes scratch/ocean/scatterlut.ts: the light that crosses a slab of water after two or more
// scattering events (REPORT.md section 23). Run from scratch/ocean: bun tools/bake-scatter.ts
//
// The medium is the one of the reference path tracer (src/pt-medium.shade.ts): the particle phase
// function is the two-term Henyey-Greenstein, with the Rayleigh share of the water molecules.
// Lengths are optical (extinction 1), so one table serves every colour and every concentration.
//
// Geometry: unit flux per unit area enters the face z = 0 with the cosine muS to its normal and
// leaves through the face z = tau towards the eye with the cosine muV. The shader takes the two
// faces upright, one on each side of a wave crest. The table holds the
// radiance of the orders 2 and up, averaged over the view azimuth. Order 1 depends on the azimuth
// strongly, so the shader computes it itself (src/slab.shade.ts). The faces do not reflect.
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const TAU_N = 32, OMEGA_N = 16, MUS_N = 4, MUV_N = 4;
const TAU_MAX = 24, OMEGA_MAX = 0.99;
const MU_MIN = 0.1;
// TAU_MAX, OMEGA_MAX, MU_MIN and the sizes are those of src/slab.shade.ts.
const TT_ALPHA = 0.99483, TT_FORWARD = 0.93496, TT_BACK = -0.39491;
const RAYLEIGH_SHARE = 0.015;
const PHOTONS = Number(process.argv[2] ?? 40000);

const tauAt = (i: number) => TAU_MAX * (i / (TAU_N - 1)) ** 2;
const omegaAt = (j: number) => OMEGA_MAX * (1 - (1 - j / (OMEGA_N - 1)) ** 2);
const muAt = (k: number, n: number) => MU_MIN + (1 - MU_MIN) * (k / (n - 1));

let seed = 0x9e3779b9;
const random = () => {
  seed ^= seed << 13; seed >>>= 0;
  seed ^= seed >>> 17;
  seed ^= seed << 5; seed >>>= 0;
  return seed / 4294967296;
};
const hg = (c: number, g: number) => (1 - g * g) / (4 * Math.PI * (1 + g * g - 2 * g * c) ** 1.5);
export const phase = (c: number) => RAYLEIGH_SHARE * (3 / (16 * Math.PI)) * (1 + c * c) + (1 - RAYLEIGH_SHARE) * (TT_ALPHA * hg(c, TT_FORWARD) + (1 - TT_ALPHA) * hg(c, TT_BACK));

function sampleCosine() {
  const v = random();
  if (random() < RAYLEIGH_SHARE) {
    const h = 4 * v - 2, root = Math.sqrt(h * h + 1);
    return Math.cbrt(root + h) - Math.cbrt(root - h);
  }
  const g = random() < TT_ALPHA ? TT_FORWARD : TT_BACK;
  const k = (1 - g * g) / (1 - g + 2 * g * v);
  return (1 + g * g - k * k) / (2 * g);
}

/** Radiance by order: [order 1, orders 2 and up], each TAU_N x MUV_N. */
function trace(omega: number, muS: number, photons: number) {
  const first = new Float64Array(TAU_N * MUV_N), rest = new Float64Array(TAU_N * MUV_N);
  const taus = Array.from({ length: TAU_N }, (_, i) => tauAt(i));
  const decay = taus.map((t) => Array.from({ length: MUV_N }, (_, k) => Math.exp(-t / muAt(k, MUV_N))));
  const muVs = Array.from({ length: MUV_N }, (_, k) => muAt(k, MUV_N));
  const value = new Float64Array(MUV_N);
  for (let p = 0; p < photons; p++) {
    let x = Math.sqrt(1 - muS * muS), y = 0, z = muS;
    let depth = 0, deepest = 0, weight = 1, order = 0;
    for (;;) {
      const step = -Math.log(1 - random());
      depth += z * step;
      if (depth < 0 || depth > TAU_MAX) break;
      deepest = Math.max(deepest, depth);
      weight *= omega;
      order++;
      const azimuth = 2 * Math.PI * random();
      const ca = Math.cos(azimuth), sa = Math.sin(azimuth);
      for (let k = 0; k < MUV_N; k++) {
        const mu = muVs[k]!, s = Math.sqrt(1 - mu * mu);
        value[k] = (weight * phase(x * s * ca + y * s * sa + z * mu) * Math.exp(depth / mu)) / mu;
      }
      const into = order === 1 ? first : rest;
      for (let i = TAU_N - 1; i >= 0 && taus[i]! >= deepest; i--) {
        for (let k = 0; k < MUV_N; k++) into[i * MUV_N + k]! += value[k]! * decay[i]![k]!;
      }
      if (weight < 0.05) {
        if (random() > weight / 0.05) break;
        weight = 0.05;
      }
      const c = Math.min(1, Math.max(-1, sampleCosine()));
      const sine = Math.sqrt(1 - c * c), turn = 2 * Math.PI * random();
      const sign = z >= 0 ? 1 : -1, a = -1 / (sign + z), b = x * y * a;
      const t1x = 1 + sign * x * x * a, t1y = sign * b, t1z = -sign * x;
      const t2x = b, t2y = sign + y * y * a, t2z = -y;
      const u = Math.cos(turn) * sine, w = Math.sin(turn) * sine;
      const nx = x * c + t1x * u + t2x * w, ny = y * c + t1y * u + t2y * w, nz = z * c + t1z * u + t2z * w;
      const l = Math.hypot(nx, ny, nz);
      x = nx / l; y = ny / l; z = nz / l;
    }
  }
  for (let i = 0; i < first.length; i++) { first[i]! /= photons; rest[i]! /= photons; }
  return { first, rest };
}

/** Order 1 in closed form, as slabSingle of src/slab.shade.ts has it. */
export function single(tau: number, omega: number, muS: number, muV: number, p: number) {
  const k = 1 / muS - 1 / muV;
  const inside = Math.abs(k) < 1e-3 ? tau : (1 - Math.exp(-k * tau)) / k;
  return ((omega * p) / (muS * muV)) * Math.exp(-tau / muV) * inside;
}

// Check of the estimator: order 1 averaged over the azimuth, against the closed form.
{
  const muS = 0.8, omega = 0.7;
  const got = trace(omega, muS, 200000).first;
  let worst = 0;
  for (const i of [4, 8, 14]) for (let k = 0; k < MUV_N; k++) {
    const mu = muAt(k, MUV_N);
    let mean = 0;
    for (let a = 0; a < 720; a++) mean += phase(Math.sqrt(1 - muS * muS) * Math.sqrt(1 - mu * mu) * Math.cos((2 * Math.PI * a) / 720) + muS * mu) / 720;
    const want = single(tauAt(i), omega, muS, mu, mean);
    // Entries under 1e-3 carry no light that a picture shows, and the estimate of them is noisy.
    if (want > 1e-3) worst = Math.max(worst, Math.abs(got[i * MUV_N + k]! / want - 1));
  }
  console.log(`order 1, Monte Carlo against the closed form: worst relative difference ${(100 * worst).toFixed(1)}%`);
  if (worst > 0.08) throw new Error('the estimator does not agree with the closed form');
}

const data = new Float32Array(TAU_N * OMEGA_N * MUS_N * MUV_N);
const t0 = performance.now();
for (let m = 0; m < MUS_N; m++) {
  for (let j = 0; j < OMEGA_N; j++) {
    const { rest } = trace(omegaAt(j), muAt(m, MUS_N), PHOTONS);
    for (let i = 0; i < TAU_N; i++) for (let k = 0; k < MUV_N; k++) data[((m * OMEGA_N + j) * TAU_N + i) * MUV_N + k] = rest[i * MUV_N + k]!;
  }
  console.log(`muS ${muAt(m, MUS_N).toFixed(3)} done, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
}
let top = 0;
for (const v of data) top = Math.max(top, v);
const half = new (globalThis as any).Float16Array(data);
const base64 = Buffer.from(half.buffer).toString('base64');
const out = `// Baked by tools/bake-scatter.ts (${PHOTONS} photons per entry row). Do not edit.
// rgba16float, ${TAU_N} x ${OMEGA_N * MUS_N}: x is the optical thickness, y is the albedo in ${MUS_N} blocks of
// the entry cosine, and rgba is the view cosine. Largest value ${top.toFixed(4)}.
export const SCATTER_SIZE: [number, number] = [${TAU_N}, ${OMEGA_N * MUS_N}];
export const SCATTER_BASE64 =
  '${base64}';
`;
writeFileSync(join(here, '..', 'scatterlut.ts'), out);
console.log(`scatterlut.ts: ${out.length} bytes, largest ${top.toFixed(4)}, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
// A few entries for the record.
for (const [w, tau] of [[0.19, 1], [0.64, 0.5], [0.64, 2], [0.64, 8], [0.77, 2]] as const) {
  const { first, rest } = trace(w, 0.8, 100000);
  let i = 0;
  while (tauAt(i) < tau) i++;
  console.log(`omega ${w}, tau ${tauAt(i).toFixed(2)}, muS 0.8, muV ${muAt(2, MUV_N).toFixed(2)}: order 1 ${first[i * MUV_N + 2]!.toFixed(4)}, orders 2+ ${rest[i * MUV_N + 2]!.toFixed(4)}`);
}
