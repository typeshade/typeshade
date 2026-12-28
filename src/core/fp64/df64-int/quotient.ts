import { f32, fn, Let, max, round, toF32, toI32, u32, vec2fT } from '../../ir/index.js';
import { widened, type Word } from '../df64-lib/pair.js';
import { INFINITY_BITS } from '../df64-lib/past-range.js';
import { factorOf, inUnitsOf } from './factor.js';
import { exponentOf, limbsOf, lowLimb, magnitudeOf, rounded } from './fixed-point.js';

const DIGIT_BITS = 24;
const GUARD_BITS = 3;
const REST_BITS = DIGIT_BITS - GUARD_BITS;
const SUBNORMAL_UP = 2 ** 64;

const scaled = (x: Word, bits: number): Word => x.mul(2 ** bits);

// Why: a remainder is far smaller than the two products it is the difference of, so wrapping i32
// arithmetic gives it exactly, however many ULP the driver's own division is off.
export const df64_div = fn('df64_div', { a: vec2fT, b: vec2fT }, (p) => {
  const up = Let(exponentOf(magnitudeOf(p.b.x)).gt(0).select(1, SUBNORMAL_UP));
  const [dividend, whole] = [Let(p.a.mul(up)), Let(p.b.mul(up))];
  const [a, b] = [factorOf(dividend.x), factorOf(whole.x)];
  const [aLow, bLow] = [inUnitsOf(a, dividend.y), inUnitsOf(b, whole.y)];
  const divisor = Let(toI32(b.whole));
  const inverse = Let(f32(1).div(b.whole));

  const start = Let(toI32(scaled(a.whole.mul(inverse), DIGIT_BITS)));
  const afterStart = Let(toI32(a.whole).shl(DIGIT_BITS).sub(start.mul(divisor)));
  const below = scaled(aLow, DIGIT_BITS).sub(toF32(start).mul(bLow));
  const step = Let(toI32(round(toF32(afterStart).add(below).mul(inverse))));

  const first = Let(start.add(step));
  const added = lowLimb(scaled(aLow, DIGIT_BITS + GUARD_BITS));
  const taken = lowLimb(scaled(toF32(first).mul(bLow), GUARD_BITS));
  const afterFirst = afterStart.sub(step.mul(divisor));
  const remainder = Let(afterFirst.shl(GUARD_BITS).add(added.low).sub(taken.low));

  const second = Let(toI32(scaled(toF32(remainder).mul(inverse), REST_BITS)));
  const afterSecond = toF32(remainder.shl(REST_BITS).sub(second.mul(divisor)));
  const cut = scaled(added.rest.sub(taken.rest), REST_BITS);
  const last = afterSecond.add(cut).sub(toF32(second).mul(bLow));
  const limbs = limbsOf(scaled(toF32(second).add(last.mul(inverse)), -DIGIT_BITS));

  const quotient = Let(
    rounded({ ...limbs, high: first.add(limbs.high) }, a.exponent.sub(b.exponent).sub(DIGIT_BITS)),
  );
  const past = p.a.x.div(p.b.x).mul(2.0);
  return max(max(a.size, b.size), magnitudeOf(quotient.x))
    .lt(u32(INFINITY_BITS))
    .and(b.exponent.gt(0))
    .select(quotient, widened(past));
});
