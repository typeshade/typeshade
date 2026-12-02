// ═══ The gallery's JavaScript reference (change 0145, amendment A2, M4.7) ═══
//
// What the `run()` of each gallery example with a host returns, computed in plain JavaScript with
// no TypeShade, and the inputs each run is called with. The unit suite holds the CPU tier to it
// (`examples/gallery-hosts.test.ts`), and `bun run gate:journeys` holds WebGPU and WebGL2 to it.
// Only the examples whose result is simple have one, as `reference.ts` is optional (O5).
//
// The only import is `../_compare.ts`, which has none, so a gate can read this file under Bun and
// the test under Vitest.

import { compareParts, type Expected, type Outputs, type Tolerance } from '../_compare.js';

export type { Drive, Outputs, Surface } from '../_compare.js';

/** The inputs each run is called with. */
export const INPUTS = {
  push: { count: 40, threshold: 0.5 },
  collect: { count: 64 },
  normalize: { count: 8 },
  terrain: { size: 32, k: [1, 9, 0.5, 6] },
  reduction: { count: 1000 },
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
  };
}

/** What differs between what a run gave back and its reference, one line each: empty when they
 *  agree. A run that threw gives its error as a string, which is one line. */
export function compare(id: string, got: Outputs | string | undefined): string[] {
  return compareParts(id, got, reference()[id]);
}
