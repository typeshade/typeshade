import { describe, it, expect } from 'bun:test';
import {
  distance,
  f32T,
  dot,
  f64FromParts,
  f64Parts,
  fn,
  length,
  mix,
  module,
  normalize,
  sqrt,
  vec2,
  vec2f64,
  vec3,
  vec3f64,
  vec4,
  vec4fT,
  type ReadonlyNode,
} from '../../ir/index.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import { fp64Lower } from '../../passes/fp64-lower.js';
import { splitF64 } from '../df64-lib.js';
import { flushSubnormals } from '../../testing/flush-subnormals.js';
import { df64_mixScale, quotientScale, rootScale, unitScale } from './range.js';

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
    name: 'product_sum',
    build: (a, b) => a.mul(b).add(b.mul(a)),
    exact: (a, b) => 2 * a * b,
  },
  {
    name: 'product_minus',
    build: (a, b) => a.mul(b).sub(a),
    exact: (a, b) => a * b - a,
  },
  {
    name: 'square_sum',
    build: (a, b) => a.mul(a).add(b.mul(b)),
    exact: (a, b) => a * a + b * b,
  },
  {
    name: 'vector_product_sum',
    build: (a, b) =>
      vec2f64(a, b)
        .mul(vec2f64(b, a))
        .add(vec2f64(b, a).mul(vec2f64(a, b))).x,
    exact: (a, b) => 2 * a * b,
  },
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

const SQUARES: ReadonlySet<string> = new Set(['sqr', 'square_sum']);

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
        expect(large).toBeGreaterThan(SQUARES.has(name) ? -1 : 50);
      },
    );

    it.each(['div', 'vector_div'])(
      '%s by a subnormal divisor gives a quotient that fits',
      (name) => {
        let large = 0;
        for (let i = 0; i < 400; i++) {
          const divisor = Math.fround(mantissa(i) * 2 ** (-149 + (i % 23)));
          const dividend = Math.fround(mantissa(i + 9) * 2 ** (-24 + (i % 27)));
          const want = dividend / divisor;
          if (!Number.isFinite(Math.fround(want))) continue;
          if (dividend >= 2 ** -4) large++;
          const [hi, lo] = run[`k_${name}`]!([dividend, 0, divisor, 0]) as [number, number];
          expect(Math.abs(hi + lo - want) / want, `${dividend} / ${divisor}`).toBeLessThan(
            RELATIVE,
          );
        }
        expect(large).toBeGreaterThan(10);
      },
    );
  },
);

describe.each(['float', 'integer'] as const)(
  'the %s flavour on a device that flushes subnormals',
  (flavor) => {
    const flushing = flushSubnormals(fp64Lower(kernels, { flavor }));
    const run = compileModuleJs(flushing, { precision: 'f32' }).fns;
    const worst = (name: string, cases: readonly (readonly [number, number, number])[]) =>
      Math.max(
        ...cases.map(([a, b, want]) => {
          const [hi, lo] = run[`k_${name}`]!([a, 0, b, 0]) as [number, number];
          return Math.abs(hi + lo - want) / Math.abs(want);
        }),
      );
    const TINY = Array.from({ length: 200 }, (_, i) =>
      Math.fround(mantissa(i) * 2 ** (-126 + (i % 40))),
    );

    it.skipIf(flavor === 'integer')('a float difference that is subnormal is 0 here', () => {
      const [hi, lo] = run['k_sub']!([2 ** -126 * 1.5, 0, 2 ** -126, 0]) as [number, number];
      expect(hi + lo).toBe(0);
    });

    it('a product of a tiny factor and a large one keeps the bits of the pair', () => {
      const cases = TINY.map((tiny, i): [number, number, number] => {
        const other = Math.fround((mantissa(i + 7) / tiny) * 2 ** ((i % 9) - 1));
        const factors = i % 2 === 0 ? ([other, tiny] as const) : ([tiny, other] as const);
        return Number.isFinite(other) ? [...factors, other * tiny] : [1, 1, 1];
      });
      expect(cases.filter(([a]) => a !== 1).length).toBeGreaterThan(150);
      for (const name of ['mul', 'vector_mul'])
        expect(worst(name, cases), name).toBeLessThan(2 ** -44);
      const twice = cases.map(([a, b, ab]) => [a, b, 2 * ab] as const);
      for (const name of ['product_sum', 'vector_product_sum'])
        expect(worst(name, twice), name).toBeLessThan(2 ** -44);
    });

    it('a quotient over a tiny divisor keeps the bits of the pair', () => {
      const cases = TINY.map((tiny, i): [number, number, number] => {
        const dividend = Math.fround(mantissa(i + 3) * tiny * 2 ** (i % 125));
        return [dividend, tiny, dividend / tiny];
      });
      for (const name of ['div', 'vector_div'])
        expect(worst(name, cases), name).toBeLessThan(2 ** -42);
    });

    it('a small quotient over a divisor whose reciprocal is subnormal is not 0', () => {
      const cases = Array.from({ length: 60 }, (_, i): [number, number, number] => {
        const divisor = Math.fround(mantissa(i) * 2 ** 127);
        const dividend = Math.fround(mantissa(i + 1) * 2 ** (60 + i));
        return [dividend, divisor, dividend / divisor];
      });
      for (const name of ['div', 'vector_div'])
        expect(worst(name, cases), name).toBeLessThan(2 ** -42);
    });

    it('the root of a tiny value keeps the bits of the pair', () => {
      expect(
        worst(
          'sqrt',
          TINY.map((tiny): [number, number, number] => [tiny, 0, Math.sqrt(tiny)]),
        ),
      ).toBeLessThan(2 ** -42);
    });

    it('a tiny product keeps its high word', () => {
      const cases = TINY.map((_, i): [number, number, number] => {
        const a = Math.fround(mantissa(i) * 2 ** (-60 - (i % 3)));
        const b = Math.fround(mantissa(i + 5) * 2 ** (-64 + (i % 20)));
        return [a, b, a * b];
      });
      for (const name of ['mul', 'vector_mul'])
        expect(worst(name, cases), name).toBeLessThan(2 ** -22);
      const twice = cases.map(([a, b, ab]) => [a, b, 2 * ab] as const);
      for (const name of ['product_sum', 'vector_product_sum'])
        expect(worst(name, twice), name).toBeLessThan(2 ** -22);
    });
  },
);

it('the flush of a negative subnormal keeps its sign, as a device does', () => {
  const product = fn('product', { a: f32T, b: f32T }, (p) => p.a.mul(p.b));
  const { fns } = compileModuleJs(flushSubnormals(module({ funcs: [product] })), {
    precision: 'f32',
  });
  expect(fns['product']!(-(2 ** -100), 2 ** -40)).toBe(-0);
  expect(fns['product']!(2 ** -100, 2 ** -40)).toBe(0);
});

describe('the bounds of the library', () => {
  const SMALLEST_NORMAL = 2 ** -126;
  const POWERS = Array.from({ length: 254 }, (_, i) => 2 ** (i - 126));
  const VALUES = POWERS.flatMap((x) => [x, -x, Math.fround(x * 1.999999)]);
  const isPower = (x: number): boolean => Number.isInteger(Math.log2(x)) && x >= SMALLEST_NORMAL;

  const probes = module({
    funcs: [
      fn('unit', { x: f32T }, ({ x }) => {
        const { down, up } = unitScale(x);
        return vec2(down, up);
      }),
      fn('quotient', { a: f32T, b: f32T }, ({ a, b }) => {
        const { dividend, divisor, back } = quotientScale(a, b);
        return vec4(dividend, divisor, back[0], back[1]);
      }),
      fn('root', { x: f32T }, ({ x }) => {
        const { radicand, root, inverseRoot } = rootScale(x);
        return vec3(radicand, root, inverseRoot);
      }),
      fn('span', { a: f32T, b: f32T }, (p) => df64_mixScale({ a: p.a, b: p.b })),
    ],
  });
  const scales = compileModuleJs(probes, { precision: 'f32' }).fns as Record<
    string,
    (...x: number[]) => number[]
  >;

  it('a unit scale brings each f32 into [1, 4) and its inverse is exact', () => {
    for (const x of VALUES) {
      const [down, up] = scales['unit']!(x) as [number, number];
      expect(Math.abs(x * down), `${x}`).toBeGreaterThanOrEqual(1);
      expect(Math.abs(x * down), `${x}`).toBeLessThan(4);
      expect([isPower(down), isPower(up), down * up]).toEqual([true, true, 1]);
    }
  });

  it('a quotient has both operands in [1, 4), and powers that no single step takes out of range', () => {
    for (const [i, a] of VALUES.entries()) {
      const b = VALUES[(i * 311) % VALUES.length]!;
      const [above, below, once, again] = scales['quotient']!(a, b) as [
        number,
        number,
        number,
        number,
      ];
      for (const x of [a * above, b * below]) {
        expect(Math.abs(x), `${a} / ${b}`).toBeGreaterThanOrEqual(1);
        expect(Math.abs(x), `${a} / ${b}`).toBeLessThan(4);
      }
      expect([above, below, once, again].every(isPower), `${a} / ${b}`).toBe(true);
      expect((above / below) * once * again, `${a} / ${b}`).toBe(1);
      expect(Math.abs(Math.log2(once) - Math.log2(again))).toBeLessThanOrEqual(1);
    }
  });

  it('a root has a radicand in [1/2, 4), and the powers of its root are exact', () => {
    for (const x of VALUES) {
      const [radicand, root, inverseRoot] = scales['root']!(x) as [number, number, number];
      expect(Math.abs(x * radicand), `${x}`).toBeGreaterThanOrEqual(0.5);
      expect(Math.abs(x * radicand), `${x}`).toBeLessThan(4);
      expect([radicand, root, inverseRoot].every(isPower), `${x}`).toBe(true);
      expect([radicand * root * root, root * inverseRoot], `${x}`).toEqual([1, 1]);
    }
  });

  it('mix halves large operands only, so a tiny one keeps its value', () => {
    expect(scales['span']!(3e38, -3e38) as unknown).toBe(0.5);
    expect(scales['span']!(2 ** -126, 2 ** 100) as unknown).toBe(1);
  });
});
