import { f32, f32T, fn, i32, Let, max, min, u32, vec2, vec2fT } from '../../ir/index.js';
import { widened, type Pair, type Word } from '../df64-lib/pair.js';
import { INFINITY_BITS } from '../df64-lib/past-range.js';
import {
  exponentOf,
  limbsOf,
  magnitudeOf,
  powerOfTwo,
  rounded,
  toBiased,
  type Bits,
} from './fixed-point.js';

// Why: the largest word has its first bit at bit 24 of the high limb, so 53 bits are held, and what
// is left after the first f32 fits an i32. Below the least exponent the scale would be an infinity.
const FIRST_BIT = 24;
const LEAST_EXPONENT = FIRST_BIT + 1;

function roundedSum(high: readonly Word[], low: readonly Word[], largest: Bits): Pair {
  const exponent = Let(max(exponentOf(largest), i32(LEAST_EXPONENT)));
  const scale = Let(powerOfTwo(i32(toBiased(toBiased(FIRST_BIT))).sub(exponent)));
  const limbs = [...high, ...low].map((word) => limbsOf(word.mul(scale)));
  return rounded(
    {
      high: limbs.map((limb) => limb.high).reduce((sum, limb) => sum.add(limb)),
      low: limbs.map((limb) => limb.low).reduce((sum, limb) => sum.add(limb)),
      rest: limbs
        .slice(high.length)
        .map((limb) => limb.rest)
        .reduce((sum, limb) => sum.add(limb), f32(0) as Word),
    },
    exponent.sub(toBiased(FIRST_BIT)),
  );
}

// Why: two words of opposite signs within a factor of 2 have an exact f32 sum. It takes their place,
// so the bits that are held start at what the two leave.
export const df64_add = fn('df64_add', { a: vec2fT, b: vec2fT }, ({ a, b }) => {
  const [sizeA, sizeB] = [Let(magnitudeOf(a.x)), Let(magnitudeOf(b.x))];
  const left = Let(a.x.add(b.x));
  const size = Let(magnitudeOf(left));
  const cancels = Let(size.le(min(sizeA, sizeB)));
  const first = Let(cancels.select(vec2(left, 0), vec2(a.x, b.x)));
  const largestLeft = max(size, max(magnitudeOf(a.y), magnitudeOf(b.y)));
  const largest = Let(cancels.select(largestLeft, max(sizeA, sizeB)));
  const sum = Let(roundedSum([first.x, first.y], [a.y, b.y], largest));
  return max(largest, magnitudeOf(sum.x))
    .lt(u32(INFINITY_BITS))
    .select(sum, widened(a.x.add(b.x).mul(2.0)));
});

// Why: a word more than 28 exponents below the other leaves the window, and is itself the error of
// a sum that rounds to the other word.
const WINDOW = 28 * 2 ** 23;

export const df64_twoSum = fn('df64_twoSum', { a: f32T, b: f32T }, ({ a, b }) => {
  const [sizeA, sizeB] = [Let(magnitudeOf(a)), Let(magnitudeOf(b))];
  const largest = Let(max(sizeA, sizeB));
  const ordered = sizeA.lt(sizeB).select(vec2(b, a), vec2(a, b));
  const near = largest.sub(min(sizeA, sizeB)).le(u32(WINDOW));
  const sum = Let(near.select(roundedSum([a, b], [], largest), ordered));
  return largest.lt(u32(INFINITY_BITS)).select(sum, widened(a.add(b)));
});

export const df64_lessPair = fn('df64_lessPair', { a: f32T, b: vec2fT }, ({ a, b }) => {
  const largest = Let(max(magnitudeOf(a), magnitudeOf(b.x)));
  return roundedSum([a, b.x.neg()], [b.y.neg()], largest).x;
});
