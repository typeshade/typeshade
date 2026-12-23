import {
  bitcastF32,
  bitcastU32,
  f32T,
  fn,
  i32,
  i32T,
  Let,
  max,
  min,
  toF32,
  toI32,
  u32,
  vec2,
  type ReadonlyNode,
} from '../../ir/index.js';
import type { Word } from '../df64-lib/pair.js';

export type Int = ReadonlyNode<'i32'>;
export type Bits = ReadonlyNode<'u32'>;

export const MAGNITUDE = 0x7fffffff;
export const LOW_BITS = 29;
const LOW_LIMIT = 2 ** LOW_BITS;
const EXPONENT_FIELD = 0xff;
const MANTISSA_BITS = 23;
const ONE_BITS = 0x3f800000;
const BIAS = 127;

export const magnitudeOf = (x: Word): Bits => bitcastU32(x).bitAnd(MAGNITUDE);

export const exponentOf = (magnitude: Bits): Int => toI32(magnitude.shr(MANTISSA_BITS));

export const powerOfTwo = (biased: Int): Word => bitcastF32(u32(biased).shl(MANTISSA_BITS));

export interface Limbs {
  readonly high: Int;
  readonly low: Int;
  readonly rest: Word;
}

export function lowLimb(below: Word): Pick<Limbs, 'low' | 'rest'> {
  const value = Let(below);
  const low = Let(toI32(value));
  return { low, rest: value.sub(toF32(low)) };
}

export function limbsOf(word: Word): Limbs {
  const value = Let(word);
  const high = Let(toI32(value));
  return { high, ...lowLimb(value.sub(toF32(high)).mul(LOW_LIMIT)) };
}

export function carried(high: Int, low: Int): { readonly high: Int; readonly low: Int } {
  const value = Let(low);
  return { high: high.add(value.shr(LOW_BITS)), low: value.bitAnd(LOW_LIMIT - 1) };
}

const df64_moved = fn('df64_moved', { x: f32T, by: i32T }, ({ x, by }) => {
  const bits = Let(bitcastU32(x));
  const from = Let(toI32(bits.shr(MANTISSA_BITS).bitAnd(EXPONENT_FIELD)));
  const to = Let(min(from.add(by), i32(EXPONENT_FIELD)));
  const moved = bits.add(u32(to.sub(from)).shl(MANTISSA_BITS));
  return bitcastF32(min(from, to).gt(0).select(moved, u32(0)));
});

// Why: a driver's fast-math reorders float sums and scales. So integers hold the value here, and
// each float operation is exact in any order: a power of two times a word, and a conversion.
const df64_rounded = fn(
  'df64_rounded',
  { high: i32T, low: i32T, below: i32T, rest: f32T, power: i32T },
  (value) => {
    const limbs = carried(value.high, value.low);
    const [high, low] = [Let(limbs.high), Let(limbs.low)];
    const size = max(magnitudeOf(toF32(high)), u32(ONE_BITS));
    const shift = Let(size.shr(MANTISSA_BITS).sub(BIAS));
    const head = Let(high.shl(u32(LOW_BITS).sub(shift)).bitOr(low.shr(shift)));
    const tail = Let(low.bitAnd(i32(1).shl(shift).sub(1)));
    const first = Let(toF32(head.bitOr(min(tail.bitOr(value.below), i32(1)))));
    const left = head.sub(toI32(first)).shl(shift).add(tail);
    const by = Let(value.power.sub(LOW_BITS));
    return vec2(
      df64_moved({ x: first, by: by.add(toI32(shift)) }),
      df64_moved({ x: toF32(left).add(value.rest), by }),
    );
  },
);

export const rounded = ({ high, low, rest }: Limbs, power: Int) =>
  df64_rounded({ high, low, below: 0, rest, power });

const FEW = 2 ** 25;

// Why: terms that cancel leave few bits in the two limbs. The limbs move up by one there, so the
// first word takes bits of the rest too.
export const df64_roundedSum = fn(
  'df64_roundedSum',
  { high: i32T, low: i32T, rest: f32T, power: i32T },
  (sum) => {
    const third = Let(toI32(sum.rest.mul(LOW_LIMIT)));
    const { high, low } = carried(sum.high, sum.low.add(third.shr(LOW_BITS)));
    const below = Let(third.bitAnd(LOW_LIMIT - 1));
    const [top, middle] = [Let(high), Let(low)];
    const both = Let(
      max(min(top, i32(3)), i32(-4))
        .shl(LOW_BITS)
        .bitOr(middle),
    );
    const moves = Let(u32(both.add(FEW)).lt(u32(2 * FEW)));
    const under = Let(moves.select(i32(0), below));
    return df64_rounded({
      high: moves.select(both, top),
      low: moves.select(below, middle),
      below: under,
      rest: toF32(under).mul(1 / LOW_LIMIT),
      power: moves.select(sum.power.sub(LOW_BITS), sum.power),
    });
  },
);

export const toBiased = (power: number): number => power + BIAS;
