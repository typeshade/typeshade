import {
  bitcastU32,
  f32,
  fn,
  i32,
  Let,
  round,
  sqrt,
  toF32,
  toI32,
  u32,
  vec2fT,
} from '../../ir/index.js';
import { widened, type Word } from '../df64-lib/pair.js';
import { factorOf, inUnitsOf, UNIT_EXPONENT } from './factor.js';
import { LOW_BITS, lowLimb, rounded } from './fixed-point.js';

const FIRST_BITS = 9;
const SECOND_BITS = 22;
const REMAINDER_BITS = 24;
const REST_BITS = 2 * FIRST_BITS + SECOND_BITS - REMAINDER_BITS;
const LEAST_NORMAL = 0x00800000;
const NORMAL_BITS = 0x7f000000;

const scaled = (x: Word, bits: number): Word => x.mul(2 ** bits);

// Why: only an even power of two has a root that is a power of two, so the whole number takes the
// factor 2 of an odd one. WGSL §15.7.4 lets a native root be 7 units off, so the first digit takes
// few of its bits and each remainder fits in an integer.
export const df64_sqrt = fn('df64_sqrt', { a: vec2fT }, ({ a }) => {
  const factor = factorOf(a.x);
  const odd = Let(toF32(factor.exponent.bitAnd(i32(1)).add(1)));
  const whole = Let(factor.whole.mul(odd));
  const low = lowLimb(scaled(inUnitsOf(factor, a.y).mul(odd), REMAINDER_BITS));

  const root = Let(sqrt(whole));
  const half = Let(f32(0.5).div(root));
  const digit = (remainder: Word, bits: number): Word =>
    scaled(remainder.mul(half), bits - FIRST_BITS);

  const first = Let(toI32(scaled(root, FIRST_BITS)));
  const afterFirst = toI32(whole)
    .shl(2 * FIRST_BITS)
    .sub(first.mul(first));
  const remainder = Let(afterFirst.shl(REMAINDER_BITS - 2 * FIRST_BITS).add(low.low));
  const second = Let(toI32(digit(toF32(remainder), REST_BITS)));
  const afterSecond = toF32(remainder.shl(REST_BITS).sub(first.shl(1).mul(second)));
  const square = scaled(toF32(second).mul(toF32(second)), -SECOND_BITS);
  const last = afterSecond.add(scaled(low.rest, REST_BITS)).sub(square);
  const third = toI32(round(digit(last, LOW_BITS - SECOND_BITS)));

  const low29 = second.shl(LOW_BITS - SECOND_BITS).add(third);
  const isNormal = bitcastU32(a.x).sub(u32(LEAST_NORMAL)).lt(u32(NORMAL_BITS));
  const power = factor.exponent.shr(1).sub(UNIT_EXPONENT / 2 + FIRST_BITS);
  return isNormal.select(
    rounded({ high: first, low: low29, rest: f32(0) }, power),
    widened(sqrt(a.x)),
  );
});
