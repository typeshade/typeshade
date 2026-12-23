import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../cpu-codegen.js';
import { f64T, floor, fn, module, sqrt } from '../ir/index.js';
import type { ModuleDecl } from '../ir/index.js';
import { fp64Lower, type Fp64Flavor } from '../passes/fp64-lower.js';
import { inexactQuotients, WGSL_LIMITS } from '../testing/inexact-quotients.js';
import { mulberry32 } from '../testing/random-ir.js';
import { splitF64 } from './df64-lib.js';

type Pair = readonly [number, number];

const source = module({
  funcs: [
    fn('sum', { a: f64T, b: f64T }, ({ a, b }) => a.add(b)),
    fn('difference', { a: f64T, b: f64T }, ({ a, b }) => a.sub(b)),
    fn('product', { a: f64T, b: f64T }, ({ a, b }) => a.mul(b)),
    fn('quotient', { a: f64T, b: f64T }, ({ a, b }) => a.div(b)),
    fn('whole_quotient', { a: f64T, b: f64T }, ({ a, b }) => floor(a.div(b))),
    fn('root', { a: f64T }, ({ a }) => sqrt(a)),
    fn('whole_root', { a: f64T }, ({ a }) => floor(sqrt(a))),
    fn('product_plus', { a: f64T, b: f64T, c: f64T }, ({ a, b, c }) => a.mul(b).add(c)),
    fn('products_apart', { a: f64T, b: f64T, c: f64T, d: f64T }, ({ a, b, c, d }) =>
      a.mul(b).sub(c.mul(d)),
    ),
    fn('squares_apart', { a: f64T, b: f64T }, ({ a, b }) => a.mul(a).sub(b.mul(b))),
  ],
});

const random = mulberry32(49);
const whole = (bits: number): number => Math.floor((1 + random()) * 2 ** (bits - 1));
const signed = (x: number): number => (random() < 0.5 ? -x : x);
const LARGEST_BITS = 46;
const upTo = (bits: number): number => 1 + Math.floor(random() * bits);
const factorsBelow = (bits: number): readonly [number, number] => {
  const bitsOfFirst = upTo(bits - 1);
  return [signed(whole(bitsOfFirst)), whole(bits - bitsOfFirst)];
};

const DEVICES: Readonly<Record<string, (m: ModuleDecl) => ModuleDecl>> = {
  'the nearest value': (m) => m,
  ...Object.fromEntries(
    Object.entries(WGSL_LIMITS).map(([limit, units]) => [limit, inexactQuotients(units)]),
  ),
};
const FLAVORS = ['float', 'integer'] as const;

type Case = readonly [name: string, args: readonly Pair[], expected: Pair];

const missesOf =
  (flavor: Fp64Flavor, device: (m: ModuleDecl) => ModuleDecl) =>
  (count: number, cases: () => readonly Case[]) => {
    const { fns } = compileModuleJs(device(fp64Lower(source, { flavor })), { precision: 'f32' });
    const run = (name: string, args: readonly Pair[]): Pair =>
      fns[name]!(...(args as unknown as never[])) as unknown as Pair;
    return Array.from({ length: count }, cases)
      .flat()
      .map(([name, args, expected]) => ({ name, args, expected, got: run(name, args) }))
      .filter(({ expected, got }) => expected[0] !== got[0] || expected[1] !== got[1]);
  };

describe.each(
  FLAVORS.flatMap((flavor) => Object.keys(DEVICES).map((device) => [flavor, device] as const)),
)('an exact result, %s flavour, where a quotient or a root is %s', (flavor, device) => {
  it('is what whole numbers of up to 46 bits give, for floor too', () => {
    const misses = missesOf(flavor, DEVICES[device]!)(400, () => {
      const [a, b] = [signed(whole(LARGEST_BITS - 1)), signed(whole(upTo(LARGEST_BITS - 1)))];
      const divisor = whole(upTo(24));
      const quotient = signed(whole(upTo(LARGEST_BITS - Math.ceil(Math.log2(divisor + 1)))));
      const root = whole(upTo(23));
      const [p, q] = factorsBelow(LARGEST_BITS - 1);
      const [r, s] = factorsBelow(LARGEST_BITS - 1);
      const [x, y] = [signed(whole(upTo(23))), whole(upTo(23))];
      const of = (x: number): Pair => splitF64(x);
      return [
        ['sum', [of(a), of(b)], of(a + b)],
        ['difference', [of(a), of(b)], of(a - b)],
        ['product', [of(quotient), of(divisor)], of(quotient * divisor)],
        ['quotient', [of(quotient * divisor), of(divisor)], of(quotient)],
        ['whole_quotient', [of(quotient * divisor), of(divisor)], of(quotient)],
        ['root', [of(root * root)], of(root)],
        ['whole_root', [of(root * root)], of(root)],
        ['product_plus', [of(p), of(q), of(a)], of(p * q + a)],
        ['products_apart', [of(p), of(q), of(r), of(s)], of(p * q - r * s)],
        ['squares_apart', [of(x), of(y)], of(x * x - y * y)],
      ];
    });
    expect(misses).toEqual([]);
  });
});

describe.each(FLAVORS)('an exact result, %s flavour', (flavor) => {
  it('is what 0, 1 and a power of two give, however far apart the two words are', () => {
    const misses = missesOf(flavor, (m) => m)(400, () => {
      const high = Math.fround(signed((1 + random()) * 2 ** (upTo(100) - 50)));
      const low = Math.fround(high * (random() - 0.5) * 2 ** -(24 + upTo(24)));
      const x: Pair = [high, low];
      const [zero, one]: Pair[] = [
        [0, 0],
        [1, 0],
      ];
      const y = splitF64(signed(1 + random()));
      const scale = 2 ** (upTo(40) - 20);
      const scaled: Pair = [high * scale, low * scale];
      return [
        ['sum', [x, zero!], x],
        ['sum', [zero!, x], x],
        ['difference', [x, zero!], x],
        ['difference', [x, x], zero!],
        ['product', [x, one!], x],
        ['product', [one!, x], x],
        ['product', [x, [scale, 0]], scaled],
        ['quotient', [x, one!], x],
        ['quotient', [scaled, [scale, 0]], x],
        ['quotient', [x, x], one!],
        ['product_plus', [x, one!, zero!], x],
        ['product_plus', [x, zero!, x], x],
        ['products_apart', [x, y, y, x], zero!],
        ['squares_apart', [x, x], zero!],
      ];
    });
    expect(misses).toEqual([]);
  });
});
