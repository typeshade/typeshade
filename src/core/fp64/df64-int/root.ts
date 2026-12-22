import { bitcastU32, f32, fn, i32, Let, sqrt, toF32, toI32, u32, vec2fT } from '../../ir/index.js';
import { widened, type Word } from '../df64-lib/pair.js';
import { factorOf, inUnitsOf, UNIT_EXPONENT } from './factor.js';
import { limbsOf, lowLimb, rounded } from './fixed-point.js';

const DIGIT_BITS = 24;
const GUARD_BITS = 2;
const REST_BITS = DIGIT_BITS - GUARD_BITS;
const ROOT_BITS = DIGIT_BITS / 2;
const LEAST_NORMAL = 0x00800000;
const NORMAL_BITS = 0x7f000000;

const scaled = (x: Word, bits: number): Word => x.mul(2 ** bits);

// Why: only an even power of two has a root that is a power of two, so the whole number takes the
// factor 2 of an odd one.
export const df64_sqrt = fn('df64_sqrt', { a: vec2fT }, ({ a }) => {
  const factor = factorOf(a.x);
  const odd = Let(toF32(factor.exponent.bitAnd(i32(1)).add(1)));
  const whole = Let(factor.whole.mul(odd));
  const low = lowLimb(scaled(inUnitsOf(factor, a.y).mul(odd), DIGIT_BITS + GUARD_BITS));

  const root = Let(sqrt(whole));
  const half = Let(f32(0.5).div(root));
  const first = Let(toI32(scaled(root, ROOT_BITS)));
  const afterFirst = toI32(whole).shl(DIGIT_BITS).sub(first.mul(first));
  const remainder = Let(afterFirst.shl(GUARD_BITS).add(low.low));

  const second = Let(toI32(scaled(toF32(remainder).mul(half), REST_BITS - ROOT_BITS)));
  const afterSecond = toF32(remainder.shl(REST_BITS).sub(first.shl(1).mul(second)));
  const square = scaled(toF32(second).mul(toF32(second)), -DIGIT_BITS);
  const last = afterSecond.add(scaled(low.rest, REST_BITS)).sub(square);
  const below = limbsOf(scaled(toF32(second).add(scaled(last.mul(half), -ROOT_BITS)), -DIGIT_BITS));

  const isNormal = bitcastU32(a.x).sub(u32(LEAST_NORMAL)).lt(u32(NORMAL_BITS));
  const power = factor.exponent.shr(1).sub(UNIT_EXPONENT / 2 + ROOT_BITS);
  return isNormal.select(
    rounded({ ...below, high: first.add(below.high) }, power),
    widened(sqrt(a.x)),
  );
});
