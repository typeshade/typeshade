import { fn, Let, vec2, vec2fT } from '../../ir/index.js';
import {
  df64_quickTwoSum,
  df64_twoProd,
  df64_twoSqrInRange,
  df64_twoSum,
  one,
} from './arithmetic.js';
import type { Pair, Word } from './pair.js';
import { ONE_STEP_PAST, unlessPastRange } from './past-range.js';

const plusCross = (product: Pair, cross: Word): Pair =>
  vec2(product.x, product.y.add(cross.mul(one)).mul(one));

export const df64_product = fn('df64_product', { a: vec2fT, b: vec2fT }, ({ a, b }) =>
  plusCross(Let(df64_twoProd({ a: a.x, b: b.x })), a.x.mul(b.y).add(a.y.mul(b.x))),
);

export const df64_square = fn('df64_square', { a: vec2fT }, ({ a }) =>
  plusCross(Let(df64_twoSqrInRange({ a: a.x })), a.x.mul(a.y).mul(2.0)),
);

export const df64_sum = fn('df64_sum', { a: vec2fT, b: vec2fT }, ({ a, b }) => {
  const sum = Let(df64_twoSum({ a: a.x, b: b.x }));
  const low = sum.y.add(a.y.add(b.y));
  return unlessPastRange(df64_quickTwoSum({ a: sum.x, b: low }), sum.x.mul(ONE_STEP_PAST));
});

export const df64_difference = fn('df64_difference', { a: vec2fT, b: vec2fT }, ({ a, b }) =>
  df64_sum({ a, b: b.neg() }),
);
