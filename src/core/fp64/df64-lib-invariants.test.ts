import { describe, expect, it } from 'bun:test';
import {
  dot,
  fn,
  module,
  f32T,
  f64T,
  vec2fT,
  vec2f64T,
  type Expr,
  type FuncDecl,
} from '../ir/index.js';
import { emitModule } from '../backends/wgsl.js';
import { callFn } from '../ir/call-fn.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { compileModule, type CpuValue } from '../oracle.js';
import { fp64Lower } from '../passes/fp64-lower.js';
import { callsIn, helpersOf, loweredForms, writtenHelpers } from '../testing/f64-forms/library.js';
import { mulberry32 } from '../testing/random-ir.js';
import { splitF64 } from './df64-lib.js';
import { vectorHelpers } from './df64-lib/vector.js';

const FLAVORS = ['float', 'integer'] as const;
const WRITTEN = writtenHelpers();

const written = (name: string): FuncDecl => WRITTEN.find((d) => d.name === name)!;

const exprsOf = (d: FuncDecl): Expr[] => {
  const out: Expr[] = [];
  for (const s of d.body) eachStmtExpr(s, (e) => eachExpr(e, (x) => void out.push(x)));
  return out;
};

const isGuard = (e: Expr): boolean => e.op === 'call' && e.fn === 'f64Guard';
const guardCount = (d: FuncDecl): number => exprsOf(d).filter(isGuard).length;

const kernels = module({
  funcs: [
    fn('k_twoSum', { a: f32T, b: f32T }, (p) => callFn('df64_twoSum', vec2fT, p.a, p.b)),
    fn('k_quickTwoSum', { a: f32T, b: f32T }, (p) => callFn('df64_quickTwoSum', vec2fT, p.a, p.b)),
    fn('k_split', { a: f32T }, (p) => callFn('df64_split', vec2fT, p.a)),
    fn('k_twoProd', { a: f32T, b: f32T }, (p) => callFn('df64_twoProd', vec2fT, p.a, p.b)),
    fn('k_twoSqr', { a: f32T }, (p) => callFn('df64_twoSqrInRange', vec2fT, p.a)),
    fn('k_add', { a: vec2fT, b: vec2fT }, (p) => callFn('df64_add', vec2fT, p.a, p.b)),
    fn('k_sub', { a: vec2fT, b: vec2fT }, (p) => callFn('df64_sub', vec2fT, p.a, p.b)),
    fn('k_sqrt', { a: vec2fT }, (p) => callFn('df64_sqrt', vec2fT, p.a)),
    fn('k_round', { a: vec2fT }, (p) => callFn('df64_round', vec2fT, p.a)),
    fn('k_mix', { a: vec2fT, b: vec2fT, t: vec2fT }, (p) =>
      callFn('df64_mix', vec2fT, p.a, p.b, p.t),
    ),
  ],
});
const helpers = compileModule(
  { ...kernels, funcs: [...WRITTEN, ...kernels.funcs] },
  { precision: 'f32' },
).fns;
const run = (name: string, ...args: CpuValue[]): number[] => helpers[name]!(...args) as number[];
const sum = (r: number[]): number => r[0]! + r[1]!;

const bitsOf = (x: number): number => {
  if (x === 0) return 0;
  let m = Math.abs(x);
  const e = Math.floor(Math.log2(m));
  m = m / 2 ** (e - 23);
  let bits = 24;
  while (bits > 0 && m % 2 === 0) {
    m /= 2;
    bits--;
  }
  return bits;
};

const ulp = (x: number): number => 2 ** (Math.floor(Math.log2(Math.abs(x))) - 23);

const PAIRS: readonly (readonly [number, number])[] = [
  [1e8, 0.5],
  [0.5, 1e8],
  [1, 2 ** -30],
  [2 ** -30, 1],
  [3.1415927, -2.7182817],
  [-1e-3, 123456.78],
  [2 ** 20, -(2 ** 20) + 0.25],
  [0.1, 0.2],
].map(([a, b]) => [Math.fround(a!), Math.fround(b!)] as const);

describe('error-free transformations stay exact', () => {
  it('twoSum is exact in either magnitude order', () => {
    for (const [a, b] of PAIRS) {
      const r = run('k_twoSum', a, b);
      expect(sum(r), `${a} + ${b}`).toBe(a + b);
      expect(r[0]).toBe(Math.fround(a + b));
    }
  });

  it('quickTwoSum is exact when |a| >= |b| and is not twoSum when it is not', () => {
    for (const [a, b] of PAIRS) {
      if (Math.abs(a) < Math.abs(b)) continue;
      expect(sum(run('k_quickTwoSum', a, b)), `${a} + ${b}`).toBe(a + b);
    }
    const violated = run('k_quickTwoSum', 0.5, 1e8);
    expect(sum(violated)).not.toBe(0.5 + 1e8);
  });

  it('split reconstructs a, with at most 12 bits in each part, over the whole range', () => {
    const top = 2 ** 128 - 2 ** 104;
    for (const a of [1e8 + 8, 0.1, 3.1415927, -2.7182817, 16777215, 2 ** 116, 1e37, top, -top]) {
      const x = Math.fround(a);
      const [hi, lo] = run('k_split', x);
      expect(hi! + lo!, `${x}`).toBe(x);
      expect(Math.abs(hi!), `hi of ${x}`).toBeLessThanOrEqual(Math.abs(x));
      expect(bitsOf(hi!), `hi of ${x}`).toBeLessThanOrEqual(12);
      expect(bitsOf(lo!), `lo of ${x}`).toBeLessThanOrEqual(12);
    }
  });

  it('split masks the bits of a and guards the low part, so neither cancels', () => {
    const vectorSplits = ([2, 3, 4] as const).map((n) => vectorHelpers(n).split.decl);
    for (const split of [written('df64_split'), ...vectorSplits]) {
      const masks = exprsOf(split).filter((x) => x.op === 'binop' && x.bop === '&');
      expect(masks, split.name).toHaveLength(1);
      expect(guardCount(split), split.name).toBe(1);
    }
  });

  it('twoProd is exact where each operand has 24 significant bits', () => {
    const wide = [2 ** 24 - 1, 2 ** 23 + 1, 0xaaaaab, 0xfff001, 0x800fff, 0xffefff];
    for (const a of wide)
      for (const b of wide) {
        const r = run('k_twoProd', a, -b);
        expect([r[0], r[1]], `${a} * ${b}`).toEqual([
          Math.fround(-a * b),
          -a * b - Math.fround(-a * b),
        ]);
      }
  });

  it('twoProd and twoSqr are exact products', () => {
    for (const [a, b] of PAIRS) {
      expect(sum(run('k_twoProd', a, b)), `${a} * ${b}`).toBe(a * b);
      expect(sum(run('k_twoSqr', a)), `${a}^2`).toBe(a * a);
    }
  });
});

describe('guard placement', () => {
  it('twoSum carries four guard multiplies and quickTwoSum two', () => {
    expect(guardCount(written('df64_twoSum'))).toBe(4);
    expect(guardCount(written('df64_quickTwoSum'))).toBe(2);
  });

  it('a constant df64 literal pair is never multiplied by the guard', () => {
    for (const d of WRITTEN) {
      const guardedLiterals = exprsOf(d).filter(
        (x) =>
          x.op === 'binop' &&
          x.bop === '*' &&
          [x.a, x.b].some(isGuard) &&
          [x.a, x.b].some((y) => y.op === 'construct' && y.args.every((z) => z.op === 'lit')),
      );
      expect(guardedLiterals, d.name).toEqual([]);
    }
  });

  it('comparators read no guard', () => {
    const comparators = helpersOf(loweredForms('float'))
      .concat(WRITTEN)
      .filter((d) => /^df64_(v\d_)?(lt|gt|le|ge|eq|ne)$/.test(d.name));
    expect(comparators.length).toBeGreaterThan(6);
    for (const d of comparators) {
      expect(guardCount(d), d.name).toBe(0);
      expect(
        d.params.map((p) => p.name),
        d.name,
      ).not.toContain('_fp64_g');
    }
  });
});

describe('composition of the arithmetic', () => {
  it('sub is add of the componentwise negation, bit for bit', () => {
    for (const [a, b] of PAIRS) {
      const x = [a, Math.fround(a * 2 ** -25)];
      const y = [b, Math.fround(b * 2 ** -26)];
      const negY = y.map((v) => -v);
      expect(run('k_sub', x, y)).toEqual(run('k_add', x, negY));
    }
  });

  it('a square splits its operand once', () => {
    expect(callsIn(written('df64_twoSqrInRange')).filter((c) => c === 'df64_split')).toHaveLength(
      1,
    );
  });
});

describe.each(FLAVORS)('results stay normalized, %s flavour', (flavor) => {
  const authored = module({
    funcs: [
      fn('a_add', { a: f64T, b: f64T }, (p) => p.a.add(p.b)),
      fn('a_mul', { a: f64T, b: f64T }, (p) => p.a.mul(p.b)),
      fn('a_sqr', { a: f64T, b: f64T }, (p) => p.a.mul(p.a)),
      fn('a_div', { a: f64T, b: f64T }, (p) => p.a.div(p.b)),
      fn('a_product_sum', { a: f64T, b: f64T }, (p) => p.a.mul(p.b).add(p.a)),
      fn('a_square_less', { a: f64T, b: f64T }, (p) => p.a.mul(p.a).sub(p.b.mul(p.b))),
      fn('less', { a: f64T, b: f64T }, (p) => p.a.sub(p.b)),
      fn('across', { a: vec2f64T, b: vec2f64T }, (p) => dot(p.a, p.b)),
    ],
  });
  const lowered = compileModule(fp64Lower(authored, { flavor }), { precision: 'f32' }).fns;

  it('lo stays within half an ulp of hi after each operation and each sum of products', () => {
    const xs = [1e8 + 0.5, 3.14159265358979, -2.718281828459045, 1 / 3, 123456.789, 2 ** -20 / 7];
    for (const name of Object.keys(lowered).filter((n) => n.startsWith('a_')))
      for (const a of xs)
        for (const b of xs) {
          const [hi, lo] = lowered[name]!(splitF64(a), splitF64(b)) as [number, number];
          if (hi !== 0) expect(Math.abs(lo), `${name} ${a} ${b}`).toBeLessThanOrEqual(ulp(hi) / 2);
        }
  });

  const random = mulberry32(5);
  const nearPairs = Array.from({ length: 4000 }, (_, i) => {
    const high = Math.fround((1 + random()) * 2 ** ((i % 40) - 20));
    const least = Math.floor(random() * 16);
    const low = (): number =>
      Math.fround((random() - 0.5) * ulp(high) * 2 ** -(least + Math.floor(random() * 3)));
    const apart = Math.floor(random() * 4) * ulp(high);
    return { a: [high + apart, low()], b: [high, low()] } as const;
  }).filter(({ a, b }) => [a, b].every(([hi, lo]) => Math.fround(hi + lo) === hi));

  it('a difference of two near pairs is the pair of its exact value', () => {
    expect(nearPairs.length).toBeGreaterThan(3000);
    for (const { a, b } of nearPairs) {
      const exact = a[0] - b[0] + (a[1] - b[1]);
      expect([...(lowered['less']!([...a], [...b]) as number[])], `${a} - ${b}`).toEqual(
        splitF64(exact).map((word) => word + 0),
      );
    }
  });

  it('hi is the f32 nearest to a dot product whose terms cancel', () => {
    for (const { a, b } of nearPairs) {
      const planes = { hi: [a[0], b[0]], lo: [a[1], b[1]] };
      const [hi, lo] = lowered['across']!(planes, { hi: [1, -1], lo: [0, 0] }) as [number, number];
      const exact = a[0] - b[0] + (a[1] - b[1]);
      expect(Math.fround(hi + lo), `${a} - ${b}`).toBe(hi);
      expect(Math.abs(hi + lo - exact), `${a} - ${b}`).toBeLessThanOrEqual(ulp(a[0]) * 2 ** -23);
    }
  });
});

describe('sqrt, round, mix', () => {
  it('sqrt of a negative is NaN, not a number', () => {
    expect(run('k_sqrt', [-4, 0])[0]).toBeNaN();
  });

  it('round lets the lo word decide a tie of the hi word', () => {
    const tiny = 2 ** -30;
    const cases: [number[], number][] = [
      [[0.5, -tiny], 0],
      [[0.5, tiny], 1],
      [[2.5, -tiny], 2],
      [[2.5, tiny], 3],
      [[-0.5, -tiny], -1],
      [[-0.5, tiny], 0],
      [[2 ** 24, 1], 2 ** 24 + 1],
      [[2 ** 24, -1], 2 ** 24 - 1],
    ];
    for (const [x, want] of cases) expect(sum(run('k_round', x)) + 0, JSON.stringify(x)).toBe(want);
  });

  it('mix widens an f32 interpolant exactly', () => {
    for (const t of [Math.fround(1 / 3), Math.fround(0.1), Math.fround(0.7777777)])
      expect(sum(run('k_mix', [0, 0], [1, 0], [t, 0]))).toBe(t);
  });
});

describe.each(FLAVORS)('the helpers of every form, %s flavour', (flavor) => {
  const emitted = helpersOf(loweredForms(flavor));

  it('are declared once each, after every helper they call', () => {
    const names = emitted.map((d) => d.name);
    expect(new Set(names).size).toBe(names.length);
    emitted.forEach((d, i) => {
      for (const callee of callsIn(d).filter((c) => c.startsWith('df64_'))) {
        expect(names.indexOf(callee), `${d.name} calls ${callee}`).toBeGreaterThanOrEqual(0);
        expect(names.indexOf(callee), `${d.name} calls ${callee}`).toBeLessThan(i);
      }
    });
  });

  it('hold no value behind a guard that is almost always taken', () => {
    expect(emitModule(loweredForms(flavor)).match(/_guard\d+/g)).toBeNull();
  });

  it('use no fma', () => {
    for (const d of emitted) expect(callsIn(d), d.name).not.toContain('fma');
  });
});
