import { fn, i32, Let, max, min, toF32, u32 } from '../../ir/index.js';
import { widened } from '../df64-lib/pair.js';
import { INFINITY_BITS } from '../df64-lib/past-range.js';
import { lanePair, lanesOf, pairVecT, type Width } from '../df64-lib/vector-types.js';
import {
  carried,
  df64_roundedSum,
  limbsOf,
  magnitudeOf,
  powerOfTwo,
  toBiased,
  type Int,
  type Limbs,
} from './fixed-point.js';
import { productOf, type Product } from './product.js';

const NO_POWER = -(2 ** 10);

const powerOf = ({ factors: [a, b], power }: Product): Int =>
  Let(min(a.exponent, b.exponent).gt(0).select(power, i32(NO_POWER)));

function movedDown({ high, low, rest }: Limbs, by: Int): Limbs {
  const scale = Let(powerOfTwo(max(i32(toBiased(0)).sub(by), i32(0))));
  const top = limbsOf(toF32(high).mul(scale));
  const below = top.low.add(low.shr(u32(min(by, i32(31)))));
  return { ...carried(top.high, below), rest: rest.mul(scale) };
}

const added = (a: Limbs, b: Limbs): Limbs => ({
  high: a.high.add(b.high),
  low: a.low.add(b.low),
  rest: a.rest.add(b.rest),
});

// Why: the products are added before anything is rounded, so a product or a partial sum past the
// largest f32 costs nothing where the sum itself is in range.
export const dotOf = (n: Width) =>
  fn(`df64_v${n}_dot`, { a: pairVecT(n), b: pairVecT(n) }, ({ a, b }) => {
    const pairs = lanesOf(n).map((c) => [lanePair(n, a, c), lanePair(n, b, c)] as const);
    const products = pairs.map(([x, y]) => productOf(x, y));
    const powers = products.map(powerOf);
    const power = Let(powers.reduce((x, y) => max(x, y)));
    const limbs = products.map(({ limbs }, i) => movedDown(limbs, Let(power.sub(powers[i]!))));
    const sum = Let(df64_roundedSum({ ...limbs.reduce(added), power }));
    return products
      .flatMap(({ factors }) => factors.map(({ size }) => size))
      .reduce((x, y) => max(x, y), magnitudeOf(sum.x))
      .lt(u32(INFINITY_BITS))
      .select(
        sum,
        widened(
          pairs
            .map(([x, y]) => x.x.mul(y.x))
            .reduce((x, y) => x.add(y))
            .mul(2.0),
        ),
      );
  });
