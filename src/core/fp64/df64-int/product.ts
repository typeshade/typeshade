import { f32, f32T, fn, Let, max, toI32, u32, vec2fT } from '../../ir/index.js';
import { widened, type Pair, type Word } from '../df64-lib/pair.js';
import { INFINITY_BITS } from '../df64-lib/past-range.js';
import { factorOf, inUnitsOf, UNIT_EXPONENT, type Factor } from './factor.js';
import { LOW_BITS, lowLimb, magnitudeOf, rounded, type Int, type Limbs } from './fixed-point.js';

const HALF_BITS = 12;
const HALF_MASK = 0xfff;
const WHOLE_BITS = 2 * HALF_BITS;

function wholeProduct(a: Word, b: Word): { readonly high: Int; readonly low: Int } {
  const [x, y] = [Let(toI32(a)), Let(toI32(b))];
  const [xHigh, xLow] = [Let(x.shr(HALF_BITS)), Let(x.bitAnd(HALF_MASK))];
  const [yHigh, yLow] = [Let(y.shr(HALF_BITS)), Let(y.bitAnd(HALF_MASK))];
  const middle = Let(xHigh.mul(yLow).add(xLow.mul(yHigh)));
  return {
    high: xHigh.mul(yHigh).add(middle.shr(HALF_BITS)),
    low: middle
      .bitAnd(HALF_MASK)
      .shl(HALF_BITS)
      .add(xLow.mul(yLow))
      .shl(LOW_BITS - WHOLE_BITS),
  };
}

const powerOfProduct = (a: Factor, b: Factor): Int =>
  a.exponent.add(b.exponent).sub(2 * UNIT_EXPONENT - WHOLE_BITS);

export interface Product {
  readonly limbs: Limbs;
  readonly power: Int;
  readonly factors: readonly [Factor, Factor];
}

export function productOf(x: Pair, y: Pair): Product {
  const [a, b] = [factorOf(x.x), factorOf(y.x)];
  const [aLow, bLow] = [inUnitsOf(a, x.y), inUnitsOf(b, y.y)];
  const { high, low } = wholeProduct(a.whole, b.whole);
  const cross = a.whole.mul(bLow).add(aLow.mul(b.whole)).add(aLow.mul(bLow));
  const below = lowLimb(cross.mul(2 ** (LOW_BITS - WHOLE_BITS)));
  return {
    limbs: { high, low: low.add(below.low), rest: below.rest },
    power: powerOfProduct(a, b),
    factors: [a, b],
  };
}

export const df64_twoProd = fn('df64_twoProd', { a: f32T, b: f32T }, (p) => {
  const [a, b] = [factorOf(p.a), factorOf(p.b)];
  const limbs = { ...wholeProduct(a.whole, b.whole), rest: f32(0) };
  return max(a.size, b.size)
    .lt(u32(INFINITY_BITS))
    .select(rounded(limbs, powerOfProduct(a, b)), widened(p.a.mul(p.b)));
});

export const df64_mul = fn('df64_mul', { a: vec2fT, b: vec2fT }, ({ a, b }) => {
  const { limbs, power, factors } = productOf(a, b);
  const product = Let(rounded(limbs, power));
  return max(max(factors[0].size, factors[1].size), magnitudeOf(product.x))
    .lt(u32(INFINITY_BITS))
    .select(product, widened(a.x.mul(b.x).mul(2.0)));
});
