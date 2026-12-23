// Verifies: Rule 11.12
import { describe, expect, it } from 'bun:test';
import type { BinOp, Expr } from '../../ir/nodes.js';
import { f32T, i32T, u32T } from '../../ir/types.js';
import { intDiv, intRem } from '../../scalar-arith.js';
import { rangeOfExpr, type RangeFacts, type ValueRange } from './value-range.js';

const wrap = (n: bigint, kind: 'i32' | 'u32'): number =>
  Number(kind === 'i32' ? BigInt.asIntN(32, n) : BigInt.asUintN(32, n));

function evaluated(bop: BinOp, a: number, b: number, kind: 'i32' | 'u32'): number {
  const [x, y] = [BigInt(a), BigInt(b)];
  switch (bop) {
    case '+':
      return wrap(x + y, kind);
    case '-':
      return wrap(x - y, kind);
    case '*':
      return wrap(x * y, kind);
    case '/':
      return intDiv(a, b, kind);
    case '%':
      return intRem(a, b, kind);
    case '&':
      return wrap(x & y, kind);
    case '|':
      return wrap(x | y, kind);
    case '^':
      return wrap(x ^ y, kind);
    case '<<':
      return wrap(x << (y & 31n), kind);
    default:
      return wrap(x >> (y & 31n), kind);
  }
}

const OPERATORS: readonly BinOp[] = ['+', '-', '*', '/', '%', '&', '|', '^', '<<', '>>'];
const ENDS = {
  i32: [-2147483648, -65536, -7, -1, 0, 1, 3, 31, 32, 65535, 2147483647],
  u32: [0, 1, 3, 7, 31, 32, 65535, 65536, 2147483648, 4294967295],
} as const;

const samples = ({ lo, hi }: ValueRange, ends: readonly number[]): number[] => [
  ...new Set([lo, Math.min(lo + 1, hi), Math.floor((lo + hi) / 2), Math.max(hi - 1, lo), hi]),
  ...ends.filter((v) => v > lo && v < hi),
];

const facts = (
  ofName: RangeFacts['ofName'],
  declared: readonly string[] = [],
  fullPrecision = true,
): RangeFacts => ({ ofName, declared: new Set(declared), fullPrecision });

describe('the range of an integer expression holds every value it computes', () => {
  for (const kind of ['i32', 'u32'] as const)
    for (const bop of OPERATORS)
      it(`${kind} ${bop}`, () => {
        const type = kind === 'i32' ? i32T : u32T;
        const ends = ENDS[kind];
        const e: Expr = {
          op: 'binop',
          type,
          bop,
          a: { op: 'varref', type, name: 'a' },
          b: { op: 'varref', type, name: 'b' },
        };
        const intervals = ends.flatMap((lo, i) => ends.slice(i).map((hi) => ({ lo, hi })));
        const outside: string[] = [];
        for (const a of intervals)
          for (const b of intervals) {
            const r = rangeOfExpr(
              e,
              facts((n) => (n.name === 'a' ? a : b)),
            )!;
            for (const x of samples(a, ends))
              for (const y of samples(b, ends)) {
                const v = evaluated(bop, x, y, kind);
                if (v < r.lo || v > r.hi)
                  outside.push(`${x} ${bop} ${y} = ${v}, outside ${r.lo}..${r.hi}`);
              }
          }
        expect(outside.slice(0, 3)).toEqual([]);
      });
});

describe('the range of a float expression', () => {
  const x: Expr = { op: 'varref', type: f32T, name: 'x' };
  const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });

  it('is unknown for a source of no known range, since it can be a NaN', () => {
    const clamped: Expr = { op: 'call', type: f32T, fn: 'clamp', args: [x, lit(0), lit(9)] };
    expect(
      rangeOfExpr(
        clamped,
        facts(() => undefined),
      ),
    ).toBeUndefined();
  });

  it('is unknown for a call of a function the module declares under a builtin name', () => {
    const floored: Expr = { op: 'call', type: f32T, fn: 'floor', args: [lit(2.5)] };
    expect(
      rangeOfExpr(
        floored,
        facts(() => undefined),
      ),
    ).toMatchObject({ lo: 2, hi: 2 });
    expect(
      rangeOfExpr(
        floored,
        facts(() => undefined, ['floor']),
      ),
    ).toBeUndefined();
  });

  it('does not claim that a difference with an error is at or above zero', () => {
    const difference: Expr = { op: 'binop', type: f32T, bop: '-', a: x, b: x };
    const r = rangeOfExpr(
      difference,
      facts(() => ({ lo: 5, hi: 5 })),
    )!;
    expect(r.lo).toBeLessThan(0);
  });

  it('is unknown for a quotient by a range that holds zero', () => {
    const quotient: Expr = { op: 'binop', type: f32T, bop: '/', a: lit(1), b: x };
    expect(
      rangeOfExpr(
        quotient,
        facts(() => ({ lo: 0, hi: 5 })),
      ),
    ).toBeUndefined();
  });

  it('is unknown where a grouping of the factors can leave the normal f32 numbers', () => {
    const scaled = (...factors: number[]): ValueRange | undefined =>
      rangeOfExpr(
        factors.reduce<Expr>(
          (a, factor) => ({ op: 'binop', type: f32T, bop: '*', a, b: lit(factor) }),
          x,
        ),
        facts(() => ({ lo: 1, hi: 8 })),
      );
    expect(scaled(0.5, 0.25)!.lo).toBeGreaterThan(0.1);
    expect(scaled(1e-23, 1e-23, 1e37)).toBeUndefined();
    expect(scaled(1e20, 1e20, 1e-28)).toBeUndefined();
    expect(scaled(1e-40)).toBeUndefined();
    expect(scaled(1e-50)).toBeUndefined();
    expect(scaled(0)).toMatchObject({ lo: 0, hi: 0 });
  });

  it('is unknown where the emit does not declare full precision', () => {
    expect(
      rangeOfExpr(
        lit(1),
        facts(() => undefined, [], false),
      ),
    ).toBeUndefined();
  });
});
