// Mean opacity of the old-foam hole pattern of src/water.shade.ts, on the CPU, by the age of the
// foam (REPORT.md section 25). Random sites stand in for the hash of the shader.
// usage: bun tools/holemean.ts
import { NOISE_PERIOD, NOISE_SIZE, noiseTexels } from '../noisetex.ts';

const noise = noiseTexels();
const per = NOISE_SIZE / NOISE_PERIOD;
function wnoise(x: number, y: number) {
  const u = x * per - 0.5, v = y * per - 0.5;
  const i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j;
  const at = (a: number, b: number) => noise[(((b % NOISE_SIZE) + NOISE_SIZE) % NOISE_SIZE) * NOISE_SIZE + (((a % NOISE_SIZE) + NOISE_SIZE) % NOISE_SIZE)]!;
  return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
}
let seed = 1;
const random = () => ((seed = (Math.imul(seed, 48271) >>> 0) % 2147483647 || 1) / 2147483647);
const N = 160;
const sites = Array.from({ length: N * N }, () => [0.15 + 0.7 * random(), 0.15 + 0.7 * random()]);
function gap(x: number, y: number) {
  const bx = Math.floor(x - 0.5), by = Math.floor(y - 0.5);
  let a = 8, b = 8;
  for (let j = 0; j <= 1; j++) for (let i = 0; i <= 1; i++) {
    const s = sites[(((by + j) % N) + N) % N * N + ((((bx + i) % N) + N) % N)]!;
    const d = Math.hypot(bx + i + s[0]! - x, by + j + s[1]! - y);
    if (d < b) b = d < a ? a : d;
    a = Math.min(a, d);
  }
  return b - a;
}
const smooth = (e0: number, e1: number, x: number) => { const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function mean(opacity: (g: number, qx: number, qy: number) => number) {
  let sum = 0, open = 0;
  const n = 200000;
  for (let k = 0; k < n; k++) {
    const qx = random() * 40, qy = random() * 40;
    const o = opacity(gap(qx / 0.34 + 7.3, qy / 0.34 + 2.9), qx, qy);
    sum += o;
    if (o < 0.4) open++;
  }
  return [sum / n, open / n] as const;
}

const openOf = (qx: number, qy: number) => smooth(-0.35, 0.35, wnoise(qx / 0.9 + 2.2, qy / 0.9 + 7.7));
const today = (g: number, qx: number, qy: number) => Math.max(1 - (0.45 + 0.65 * openOf(qx, qy)) * smooth(0.05, 0.5, g), 0);
const [R0, R1, D0, D1, BURST, SOFT] = (process.argv[2] ?? '0.38,0.14,0.62,0.82,0.6,0.12').split(',').map(Number) as [number, number, number, number, number, number];
const aged = (ripe: number) => (g: number, qx: number, qy: number) => {
  const burst = ripe * Math.max(wnoise(qx / 0.45 + 4.9, qy / 0.45 + 0.6) + 0.05, 0) * BURST;
  const rim = mix(R0, R1, ripe);
  const hole = smooth(rim - SOFT, rim + SOFT, g + burst);
  return Math.max(1 - (mix(D0, D1, ripe) + 0.4 * openOf(qx, qy)) * hole, 0);
};

const show = (name: string, [m, o]: readonly [number, number]) => console.log(`${name}: mean opacity ${m.toFixed(3)}, share below 0.4 ${(100 * o).toFixed(1)}%`);
show('today', mean(today));
for (const ripe of [0, 0.25, 0.5, 0.75, 1]) show(`ripe ${ripe}`, mean(aged(ripe)));
