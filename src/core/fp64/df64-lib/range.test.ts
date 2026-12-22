import { describe, it, expect } from 'bun:test';
import {
  distance,
  dot,
  f64FromParts,
  f64Parts,
  fn,
  length,
  mix,
  module,
  normalize,
  sqrt,
  vec2f64,
  vec3f64,
  vec4fT,
  type ReadonlyNode,
} from '../../ir/index.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import { fp64Lower } from '../../passes/fp64-lower.js';
import { splitF64 } from '../df64-lib.js';
import { DF64_RANGE } from './range.js';

type F64 = ReadonlyNode<'f64'>;
type Row = readonly [number, number, number, number];
interface Operation {
  readonly name: string;
  readonly build: (a: F64, b: F64) => F64;
  readonly exact: (a: number, b: number) => number;
}

const OPERATIONS: readonly Operation[] = [
  { name: 'add', build: (a, b) => a.add(b), exact: (a, b) => a + b },
  { name: 'sub', build: (a, b) => a.sub(b), exact: (a, b) => a - b },
  { name: 'mul', build: (a, b) => a.mul(b), exact: (a, b) => a * b },
  { name: 'sqr', build: (a) => a.mul(a), exact: (a) => a * a },
  { name: 'div', build: (a, b) => a.div(b), exact: (a, b) => a / b },
  {
    name: 'sqrt',
    build: (a) => sqrt(a.mul(a.lt(0).select(-1, 1))),
    exact: (a) => Math.sqrt(Math.abs(a)),
  },
  { name: 'mix', build: (a, b) => mix(a, b, 0.25), exact: (a, b) => a * 0.75 + b * 0.25 },
  {
    name: 'mix_apart',
    build: (a, b) => mix(a, b.neg(), 0.25),
    exact: (a, b) => a * 0.75 - b * 0.25,
  },
  { name: 'length', build: (a, b) => length(vec2f64(a, b)), exact: (a, b) => Math.hypot(a, b) },
  {
    name: 'distance',
    build: (a, b) => distance(vec2f64(a, b), vec2f64(b, a)),
    exact: (a, b) => Math.hypot(a - b, b - a),
  },
  {
    name: 'normalize',
    build: (a, b) => normalize(vec3f64(a, b, a)).y,
    exact: (a, b) => b / Math.hypot(a, b, a),
  },
  { name: 'dot', build: (a, b) => dot(vec2f64(a, b), vec2f64(b, a)), exact: (a, b) => 2 * a * b },
  {
    name: 'vector_mul',
    build: (a, b) => vec2f64(a, b).mul(vec2f64(b, a)).x,
    exact: (a, b) => a * b,
  },
  {
    name: 'vector_div',
    build: (a, b) => vec2f64(a, b).div(vec2f64(b, a)).x,
    exact: (a, b) => a / b,
  },
];

const kernels = module({
  funcs: OPERATIONS.map(({ name, build }) =>
    fn(`k_${name}`, { w: vec4fT }, (p) =>
      f64Parts(build(f64FromParts(p.w.x, p.w.y), f64FromParts(p.w.z, p.w.w))),
    ),
  ),
});

const F32_MAX = 2 ** 128 - 2 ** 104;
const EXPONENTS = [
  ...Array.from({ length: 12 }, (_, i) => -72 + 12 * i),
  ...Array.from({ length: 18 }, (_, i) => 76 + 3 * i),
];
const rowOf = (a: number, b: number): Row => [...splitF64(a), ...splitF64(b)];
const mantissa = (i: number): number => 1 + ((i * 0.6180339887498949) % 1) * 0.999999;

const ROWS: readonly Row[] = [
  ...EXPONENTS.flatMap((ea, i) =>
    EXPONENTS.map((eb, j) =>
      rowOf(
        (i % 2 === 0 ? 1 : -1) * mantissa(i * 37 + j) * 2 ** ea,
        (j % 3 === 0 ? -1 : 1) * mantissa(j * 41 + i + 1) * 2 ** eb,
      ),
    ),
  ),
  ...Array.from({ length: 40 }, (_, i) => F32_MAX * (1 - 2 ** -24 * (i + 1))).flatMap((top, i) => {
    const b = mantissa(i) * 2 ** (3 * i);
    return [rowOf(top / b, b), rowOf(top, b), rowOf(top, -top), rowOf(top, top)];
  }),
];

const FLUSH_FREE = 2 ** -70;
const RELATIVE = 2 ** -42;

describe.each(['float', 'integer'] as const)(
  'the %s flavour over the exponents of f32',
  (flavor) => {
    const run = compileModuleJs(fp64Lower(kernels, { flavor }), { precision: 'f32' }).fns;

    it.each(OPERATIONS)(
      '$name gives the exact value wherever it fits an f32',
      ({ name, exact }) => {
        const wrong: string[] = [];
        let large = 0;
        for (const row of ROWS) {
          const a = row[0] + row[1];
          const b = row[2] + row[3];
          const want = exact(a, b);
          if (!Number.isFinite(Math.fround(want)) || Math.abs(want) < FLUSH_FREE) continue;
          if (Math.max(Math.abs(a), Math.abs(b)) >= 2 ** 116) large++;
          const [hi, lo] = run[`k_${name}`]!(row as unknown as number[]) as [number, number];
          if (!(Math.abs(hi + lo - want) <= RELATIVE * Math.abs(want)))
            wrong.push(`${name}(${a}, ${b}) is ${want}, got ${hi} + ${lo}`);
        }
        expect(wrong.slice(0, 5)).toEqual([]);
        expect(large).toBeGreaterThan(name === 'sqr' ? -1 : 50);
      },
    );
  },
);

describe('the bounds of the library', () => {
  const SMALLEST_NORMAL = 2 ** -126;

  it('a scaled divisor has a normal reciprocal, and the scale is a power of two', () => {
    const { above, down } = DF64_RANGE.quotient;
    expect(1 / above).toBeGreaterThanOrEqual(SMALLEST_NORMAL);
    expect(1 / (F32_MAX * down)).toBeGreaterThanOrEqual(SMALLEST_NORMAL);
    expect(Number.isInteger(Math.log2(down))).toBe(true);
  });

  it('a scaled root leaves room above the square, and its inverse scale is exact', () => {
    const { above, down } = DF64_RANGE.root;
    expect(above).toBeLessThan(F32_MAX / 2);
    expect(F32_MAX * down).toBeLessThan(F32_MAX / 2);
    expect(Number.isInteger(Math.log2(down) / 2)).toBe(true);
  });

  it('four scaled lanes have a sum of squares that fits, and the longest lane no lost square', () => {
    const { above, down, below, up } = DF64_RANGE.length;
    for (const lane of [above, F32_MAX * down, below * up])
      expect(4 * lane ** 2).toBeLessThan(F32_MAX);
    for (const lane of [above * down, below, SMALLEST_NORMAL * up])
      expect(lane ** 2).toBeGreaterThanOrEqual(2 ** -80);
  });
});
