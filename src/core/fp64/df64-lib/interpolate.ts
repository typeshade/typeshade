import { fn, Let, vec2fT } from '../../ir/index.js';
import { df64_sub } from './arithmetic.js';
import { scaledBack } from './past-range.js';
import { df64_product, df64_sum } from './product-sum.js';
import { df64_mixScale, mixUnscale } from './range.js';

export const df64_mix = fn('df64_mix', { a: vec2fT, b: vec2fT, t: vec2fT }, (p) => {
  const scale = Let(df64_mixScale({ a: p.a.x, b: p.b.x }));
  const a = Let(p.a.mul(scale));
  const span = df64_sub({ a: p.b.mul(scale), b: a });
  const mixed = Let(df64_sum({ a, b: df64_product({ a: span, b: p.t }) }));
  return scaledBack(mixed, mixUnscale(scale));
});
