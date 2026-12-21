// ═══ The gallery's JavaScript reference (change 0145, amendment A2, M4.7) ═══
//
// What the `run()` of each gallery example with a host returns, computed in plain JavaScript with
// no TypeShade, and the inputs each run is called with. The unit suite holds the CPU tier to it
// (`examples/gallery-hosts.test.ts`), and `bun run gate:journeys` holds WebGPU and WebGL2 to it.
// Only the examples whose result is simple have one, as `reference.ts` is optional (O5).
//
// The only import is `../_compare.ts`, which has none, so a gate can read this file under Bun and
// the test under `bun test`.

import { compareParts, type Expected, type Outputs, type Tolerance } from '../_compare.js';

export type { Drive, Outputs, Surface } from '../_compare.js';

/** The inputs each run is called with. */
export const INPUTS = {
  push: { count: 40, threshold: 0.5 },
  collect: { count: 64 },
  normalize: { count: 8 },
  terrain: { size: 32, k: [1, 9, 0.5, 6] },
  reduction: { count: 1000 },
  arrayLength: { count: 100 },
  histogram: { count: 200 },
  windows: { count: 100 },
  logged: { count: 8 },
  rules: { count: 8 },
  fall: { count: 8, dt: 0.125 },
  bounce: { count: 20, delta: 0.25 },
  scratch: { count: 100 },
  sync: { count: 64 },
  override: { count: 1000 },
  sums: { groups: 16 },
  tile: { width: 20, height: 12 },
} as const;

const EXACT: Tolerance = { absolute: 0 };

/** `f32` arithmetic against this `f64` reference: a product, a sum or a mean of `f32` numbers. */
const FLOAT: Tolerance = { absolute: 1e-4, relative: 1e-4 };

/** A GPU's sine and cosine of a value below ten: WebGPU gave 3e-4 from the `f64` value for the
 *  terrain of `loop-kernel`, on the software adapter of the gate. */
const TRIG: Tolerance = { absolute: 1e-3, relative: 1e-3 };

const part = (values: readonly number[], tolerance: Tolerance): Expected => ({
  values,
  tolerance,
});

function collected(): Record<string, Expected> {
  const { count } = INPUTS.collect;
  const pixels = Array.from({ length: count }, (_, i) => (i * 5) % 7);
  const last = new Map<number, number>();
  pixels.forEach((label, i) => last.set(label, i / 4));
  const seen = [...new Set(pixels.filter((label) => label !== 0))];
  return {
    seen: part(seen, EXACT),
    count: part([seen.length], EXACT),
    keys: part([...last.keys()], EXACT),
    values: part([...last.values()], EXACT),
    found: part(
      Array.from({ length: 10 }, (_, key) => last.get(key) ?? -1),
      EXACT,
    ),
  };
}

function normalized(): Record<string, Expected> {
  const xs = Array.from({ length: INPUTS.normalize.count }, (_, i) => i + 1);
  const length = Math.sqrt(xs.reduce((a, x) => a + x * x, 0));
  const unit = xs.map((x) => x / length);
  return {
    normalized: part(unit, FLOAT),
    first: part([unit.findIndex((x) => x > 0.5)], EXACT),
  };
}

function terrain(): Record<string, Expected> {
  const { size, k } = INPUTS.terrain;
  const image = Array.from({ length: size * size }, (_, i) => {
    const x = (i % size) / size;
    const y = Math.floor(i / size) / size;
    return k[0] * Math.sin(x * k[1]) + k[2] * Math.cos(y * k[3]);
  });
  return { image: part(image, TRIG) };
}

function reduced(): Record<string, Expected> {
  const xs = Array.from({ length: INPUTS.reduction.count }, (_, i) => (i % 10) + 1);
  const mean = xs.reduce((a, x) => a + x, 0) / xs.length;
  const squares = xs.reduce((a, x) => a + x * x, 0) / xs.length;
  const bins = Array.from({ length: 10 }, (_, bin) => xs.filter((x) => x - 1 === bin).length);
  return {
    total: part([xs.reduce((a, x) => a + x, 0)], EXACT),
    mean: part([mean], FLOAT),
    variance: part([squares - mean * mean], FLOAT),
    bins: part(bins, EXACT),
  };
}

function scaled(): Record<string, Expected> {
  const { count } = INPUTS.arrayLength;
  return {
    dst: part(
      Array.from({ length: count }, (_, i) => (i + 1) * 2),
      EXACT,
    ),
  };
}

const histogramInput = (): number[] =>
  Array.from({ length: INPUTS.histogram.count }, (_, i) => Math.fround(((i * 7) % 20) / 20));

const binOf = (x: number): number => Math.floor(Math.min(Math.max(x, 0), 0.999) * 8);

function histogrammed(): Record<string, Expected> {
  const xs = histogramInput();
  const bins = Array.from({ length: 8 }, (_, bin) => xs.filter((x) => binOf(x) === bin).length);
  return {
    bins: part(bins, EXACT),
    count: part([xs.length], EXACT),
    maxBin: part([Math.max(...xs.map(binOf))], EXACT),
  };
}

/** The values `firstValue` may hold: the first invocation to count itself is not named, so each
 *  value of the input is possible. */
const firstValues = (): Set<number> =>
  new Set(histogramInput().map((x) => Math.trunc(Math.fround(x * 1000))));

function windowed(): Record<string, Expected> {
  const { count } = INPUTS.windows;
  const input = Array.from({ length: count * 8 }, (_, i) => (i % 13) + 1);
  const output = Array.from({ length: count }, (_, w) =>
    input.slice(w * 8, w * 8 + 8).reduce((a, x) => a + x, 0),
  );
  return { output: part(output, EXACT) };
}

function doubled(): Record<string, Expected> {
  const xs = Array.from({ length: INPUTS.logged.count }, (_, i) => i + 1);
  return {
    out: part(
      xs.map((x) => x * 2),
      EXACT,
    ),
  };
}

function looped(): Record<string, Expected> {
  const xs = Array.from(
    { length: INPUTS.rules.count },
    (_, i) => ((i * 5) % 7) - (i % 4 === 3 ? 3 : 0),
  );
  const halved = xs.map((x, i) => (i === 4 || i === 2 || i === 1 ? 0 : x));
  const nearest = xs.reduce((best, x) => (Math.abs(x - 4.2) < Math.abs(best - 4.2) ? x : best));
  const prefix = xs.map((_, i) => xs.slice(0, i + 1).reduce((a, x) => a + x, 0));
  return {
    halved: part(halved, EXACT),
    first: part([xs.findIndex((x) => x < 0)], EXACT),
    nearest: part([nearest], EXACT),
    prefix: part(prefix, EXACT),
    counted: part(xs, EXACT),
    logged: part(
      xs.map((x) => x * 2),
      EXACT,
    ),
  };
}

function at(xs: readonly number[], i: number): number {
  const x = xs[i];
  if (x === undefined) throw new Error(`reference: no element ${i}`);
  return x;
}

function fallen(): Record<string, Expected> {
  const { count, dt } = INPUTS.fall;
  const pos: number[] = [];
  const vel: number[] = [];
  for (let i = 0; i < count; i++) {
    const p = [i, 0.0625 * (i % 4), 0.5 * i, 1];
    const v = [0.5, i % 2 === 0 ? -2 : 3, 0.25 * i, 0];
    const w = v.map((x, axis) => x + (axis === 1 ? -9.8 * dt : 0));
    const q = p.map((x, axis) => x + at(w, axis) * dt);
    if (at(q, 1) < 0) {
      q[1] = -at(q, 1);
      w[1] = -at(w, 1) * 0.8;
    }
    pos.push(...q);
    vel.push(...w);
  }
  return { pos: part(pos, FLOAT), vel: part(vel, FLOAT) };
}

function ticked(): Record<string, Expected> {
  const { count, delta } = INPUTS.bounce;
  const pos: number[] = [];
  const vel: number[] = [];
  for (let i = 0; i < count; i++) {
    const slow = i % 7 === 6;
    const v = [slow ? 0.002 : 0.5 + 0.25 * (i % 3), slow ? 0.004 : i % 3 === 0 ? -2 : 1];
    const p = [0.5 * i + at(v, 0) * delta, 0.125 + 0.25 * (i % 4) + at(v, 1) * delta];
    if (at(p, 1) < 0) {
      p[1] = -at(p, 1);
      v[1] = -at(v, 1) * 0.8;
    }
    if (Math.hypot(at(v, 0), at(v, 1)) < 0.01) v.fill(0);
    pos.push(...p);
    vel.push(...v);
  }
  return {
    pos: part(pos, FLOAT),
    vel: part(vel, FLOAT),
    age: part(Array<number>(count).fill(1), EXACT),
  };
}

function squared(): Record<string, Expected> {
  const { count } = INPUTS.scratch;
  const xs = Array.from({ length: count }, (_, i) => (i % 9) - 4);
  return {
    dst: part(
      xs.map((x) => x * x),
      EXACT,
    ),
    counts: part(Array<number>(count).fill(2), EXACT),
  };
}

const SYNC_CLAIMS = 64;

function synchronised(winner: number): Record<string, Expected> {
  const out = Array.from(
    { length: INPUTS.sync.count },
    (_, i) => i * 3 + winner + (i === winner ? 0 : winner + 1),
  );
  return { claimed: part([winner + 1], EXACT), out: part(out, EXACT) };
}

function overridden(): Record<string, Expected> {
  const { count } = INPUTS.override;
  return {
    dst: part(
      Array.from({ length: count }, (_, i) => (i % 17) - 8),
      EXACT,
    ),
  };
}

function summed(): Record<string, Expected> {
  const { groups } = INPUTS.sums;
  const sums = Array.from({ length: groups }, (_, g) =>
    Array.from({ length: 64 }, (_, i) => ((g * 64 + i) % 7) - 3).reduce((a, x) => a + x, 0),
  );
  return { sums: part(sums, EXACT) };
}

function blurred(): Record<string, Expected> {
  const { width, height } = INPUTS.tile;
  const at = (x: number, y: number): number =>
    ((Math.min(y, height - 1) * width + Math.min(x, width - 1)) * 3) % 11;
  const dst: number[] = [];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [lx, ly] = [x % 8, y % 8];
      const [x0, y0] = [x - lx, y - ly];
      const sum =
        at(x, y) +
        at(x0 + Math.max(lx - 1, 0), y) +
        at(x0 + Math.min(lx + 1, 7), y) +
        at(x, y0 + Math.max(ly - 1, 0)) +
        at(x, y0 + Math.min(ly + 1, 7));
      dst.push(sum / 5);
    }
  return { dst: part(dst, FLOAT) };
}

/** The reference of each gallery example with a host, by id, each part with its tolerance. */
export function reference(): Readonly<Record<string, Readonly<Record<string, Expected>>>> {
  const { count, threshold } = INPUTS.push;
  const strong = Array.from({ length: count }, (_, i) => ((i * 7) % 10) / 10)
    .map((x, i) => [x, i] as const)
    .filter(([x]) => x > threshold)
    .map(([, i]) => i);
  return {
    'kernel-push': { indices: part(strong, EXACT) },
    'kernel-set-unique': collected(),
    'kernel-array-methods': normalized(),
    'loop-kernel': terrain(),
    'loop-reduction': reduced(),
    'array-length': scaled(),
    'atomic-histogram': histogrammed(),
    'compute-reduction-twin': windowed(),
    'gpu-console': doubled(),
    'loop-on-cpu': looped(),
    'loop-struct-array': fallen(),
    'particle-step': ticked(),
    'workgroup-scratch': squared(),
    'compute-sync': synchronised(0),
    'workgroup-override': overridden(),
    'workgroup-reduce': summed(),
    'workgroup-tile-2d': blurred(),
  };
}

/** What differs between what a run gave back and its reference, one line each: empty when they
 *  agree. A run that threw gives its error as a string, which is one line. `atomic-histogram` is
 *  held to the set of values its first arrival may hold, since which invocation counts itself
 *  first is not named. */
export function compare(id: string, got: Outputs | string | undefined): string[] {
  if (id === 'compute-sync' && typeof got === 'object') return compareSync(got);
  const lines = compareParts(id, got, reference()[id]);
  if (id === 'atomic-histogram' && typeof got === 'object') {
    const first = got['firstValue']?.[0];
    if (first === undefined || !firstValues().has(first))
      lines.push(`${id}.firstValue: ${first} is a value of no element of the input`);
  }
  return lines;
}

/** `compute-sync` is held to the result of the winner it reports: which invocation wins the
 *  compare-exchange is not named, so `claimed` may hold the claim of any of the 64 invocations, and
 *  `out` must be what that winner gives. */
function compareSync(got: Outputs): string[] {
  const claimed = got['claimed']?.[0];
  if (claimed === undefined || !Number.isInteger(claimed) || claimed < 1 || claimed > SYNC_CLAIMS)
    return [`compute-sync.claimed: ${claimed} is the claim of no invocation (1 to ${SYNC_CLAIMS})`];
  return compareParts('compute-sync', got, synchronised(claimed - 1));
}
