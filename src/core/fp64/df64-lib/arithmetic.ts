// Why: the guarded EFT formulation is luma.gl's (via DSFUN90, the CUDA SDK dsadd/dsmul and
// Thall's twoSum / quickTwoSum / Veltkamp split / twoProd). WGSL §15.7.5 permits reassociation
// and fusion, Metal defaults to fast-math, and ANGLE's D3D compiler reassociates, and neither
// WGSL nor GLSL ES 3.00 has a `precise` qualifier. Each error term of twoSum and quickTwoSum
// and the low part of the split carry one guard factor, a runtime-opaque 1.0 (the `f64Guard`
// texel fetch).
// It is a texture and not a uniform because drivers specialize pipelines on observed uniform
// values and hot-swap re-optimized variants (seen on Windows/NVIDIA); none folds a texel.

// Why: the ~48 bits rest on f32 `+ - *` rounding to nearest, ties to even. GLSL ES 3.00 §4.5.1
// leaves the rounding mode undefined and lets any operation flush a subnormal, and WGSL fixes
// no rounding mode, so the claim rests on hardware practice, not on either spec. A flushed
// subnormal costs the low word of a result below about 2^-102.

// Why: twoProd is split-based, not FMA-based, because WGSL fma() accuracy is "inherited from
// x*y+z" and fusion is not guaranteed.

// Why: the emit optimizer keeps calls to these helpers opaque through `opaque: true`, which
// fp64-lower stamps, and not through a name test: `mangle` renames this library on purpose, so
// a name test held or not depending on plugin order (X-GIS #1926).

import {
  fn,
  Let,
  Var,
  vec2,
  sqrt,
  bitcastU32,
  bitcastF32,
  f32,
  f32T,
  vec2fT,
  u32T,
  f64GuardOne,
} from '../../ir/index.js';
import type { Pair, Word } from './pair.js';
import { unlessPastRange } from './past-range.js';
import {
  df64_quotientScale,
  df64_rootScale,
  df64_splitRounding,
  rootScaleRoot,
  rootUnscale,
} from './range.js';

export const one = f64GuardOne() as Word;

export const df64_twoSum = fn('df64_twoSum', { a: f32T, b: f32T }, (p) => {
  const s = Let(p.a.add(p.b));
  const v = Let(s.mul(one).sub(p.a).mul(one));
  const e = Let(p.a.sub(s.sub(v).mul(one)).mul(one).add(p.b.sub(v)));
  return vec2(s, e);
});

export const df64_quickTwoSum = fn('df64_quickTwoSum', { a: f32T, b: f32T }, (p) => {
  const s = Let(p.a.add(p.b).mul(one));
  const e = Let(p.b.sub(s.sub(p.a).mul(one)));
  return vec2(s, e);
});

// Why: the split keeps the top 12 bits of the significand by a mask, since Dekker's 4097 * a
// overflows from 2^116. Cut toward zero, no partial product exceeds the product, so none overflows.
// A small product rounds instead: its partial products then lose less where a device flushes.
export const SPLIT_MASK = 0xfffff000;

export const df64_split = fn('df64_split', { a: f32T, rounding: u32T }, (p) => {
  const hi = Let(bitcastF32(bitcastU32(p.a).add(p.rounding).bitAnd(SPLIT_MASK)));
  const lo = Let(p.a.mul(one).sub(hi));
  return vec2(hi, lo);
});

export const df64_twoProd = fn('df64_twoProd', { a: f32T, b: f32T }, (p) => {
  const prod = Let(p.a.mul(p.b));
  const rounding = Let(df64_splitRounding({ product: prod }));
  const aS = Let(df64_split({ a: p.a, rounding }));
  const bS = Let(df64_split({ a: p.b, rounding }));
  const e = Let(
    aS.x.mul(bS.x).sub(prod).add(aS.x.mul(bS.y)).add(aS.y.mul(bS.x)).add(aS.y.mul(bS.y)),
  );
  return vec2(prod, e);
});

export const df64_twoSqr = fn('df64_twoSqr', { a: f32T }, (p) => {
  const prod = Let(p.a.mul(p.a));
  const aS = Let(df64_split({ a: p.a, rounding: df64_splitRounding({ product: prod }) }));
  const e = Let(
    aS.x
      .mul(aS.x)
      .sub(prod)
      .mul(one)
      .add(aS.x.mul(aS.y).mul(2.0).mul(one))
      .add(aS.y.mul(aS.y).mul(one)),
  );
  return vec2(prod, e);
});

export const df64_add = fn('df64_add', { a: vec2fT, b: vec2fT }, (p) => {
  const s = Var(df64_twoSum({ a: p.a.x, b: p.b.x }));
  const first = Let(s.x);
  const t = Let(df64_twoSum({ a: p.a.y, b: p.b.y }));
  s.y.assign(s.y.add(t.x));
  s.assign(df64_quickTwoSum({ a: s.x, b: s.y }));
  s.y.assign(s.y.add(t.y));
  return unlessPastRange(first, df64_quickTwoSum({ a: s.x, b: s.y }), first);
});

export const df64_sub = fn('df64_sub', { a: vec2fT, b: vec2fT }, (p) =>
  df64_add({ a: p.a, b: p.b.neg() }),
);

export const df64_mul = fn('df64_mul', { a: vec2fT, b: vec2fT }, (p) => {
  const prod = Var(df64_twoProd({ a: p.a.x, b: p.b.x }));
  const first = Let(prod.x);
  prod.y.assign(prod.y.add(p.a.x.mul(p.b.y)));
  prod.assign(df64_quickTwoSum({ a: prod.x, b: prod.y }));
  prod.y.assign(prod.y.add(p.a.y.mul(p.b.x)));
  return unlessPastRange(first, df64_quickTwoSum({ a: prod.x, b: prod.y }), first);
});

export const df64_sqr = fn('df64_sqr', { a: vec2fT }, (p) => {
  const prod = Var(df64_twoSqr({ a: p.a.x }));
  const first = Let(prod.x);
  prod.y.assign(prod.y.add(p.a.x.mul(p.a.y).mul(2.0)));
  return unlessPastRange(first, df64_quickTwoSum({ a: prod.x, b: prod.y }), first);
});

export const df64_lessPair = fn('df64_lessPair', { a: f32T, b: vec2fT }, (p) =>
  p.a.sub(p.b.x).mul(one).sub(p.b.y),
);

const threeWords = (first: Word, second: Word, third: Word): Pair => {
  const sum = Let(df64_quickTwoSum({ a: first, b: second }));
  return df64_quickTwoSum({ a: sum.x, b: sum.y.add(third) });
};

const lessProduct = (a: Word, product: Pair, rest: Word): Pair => {
  const high = Let(df64_twoSum({ a: a.sub(product.x).mul(one), b: product.y.neg() }));
  const low = Let(df64_twoSum({ a: high.x, b: rest }));
  return vec2(low.x, high.y.add(low.y));
};

// Why: WGSL lets 1 / b and sqrt(a) be a few ULP off (§15.7.4), and one correction leaves the square
// of that error in the last bits. A second one takes it out, so an exact quotient stays exact.
export const df64_div = fn('df64_div', { a: vec2fT, b: vec2fT }, (p) => {
  const scale = Let(df64_quotientScale({ a: p.a.x, b: p.b.x }));
  const a = Let(p.a.mul(scale));
  const b = Let(p.b.mul(scale));
  const inverse = Let(one.div(b.x));
  const first = Let(a.x.mul(inverse));
  const product = Let(df64_twoProd({ a: first, b: b.x }));
  const rest = Let(lessProduct(a.x, product, a.y.sub(first.mul(b.y))));
  const second = Let(rest.x.mul(inverse));
  const last = Let(
    df64_lessPair({ a: rest.x, b: df64_twoProd({ a: second, b: b.x }) })
      .add(rest.y)
      .sub(second.mul(b.y)),
  );
  return unlessPastRange(last, threeWords(first, second, last.mul(inverse)), first);
});

export const df64_sqrt = fn('df64_sqrt', { a: vec2fT }, (p) => {
  const scale = Let(df64_rootScale({ a: p.a.x }));
  const a = Let(p.a.mul(scale));
  const inverse = Let(one.div(sqrt(a.x)));
  const half = Let(inverse.mul(0.5));
  const first = Let(a.x.mul(inverse));
  const rest = Let(lessProduct(a.x, Let(df64_twoSqr({ a: first })), a.y));
  const second = Let(rest.x.mul(half));
  const last = Let(
    df64_lessPair({
      a: rest.x,
      b: df64_twoProd({ a: first.mul(2), b: second }),
    })
      .add(rest.y)
      .sub(second.mul(second)),
  );
  const root = threeWords(first, second, last.mul(half)).mul(rootUnscale(scale));
  return unlessPastRange(first, root, p.a.x.ge(0).select(p.a.x, first));
});

export const df64_inverseSqrt = fn('df64_inverseSqrt', { a: vec2fT }, (p) => {
  const scale = Let(df64_rootScale({ a: p.a.x }));
  const a = Let(p.a.mul(scale));
  const first = Let(one.div(sqrt(a.x)));
  const square = Let(df64_twoSqr({ a: first }));
  const rest = Let(
    df64_lessPair({ a: f32(1), b: df64_twoProd({ a: a.x, b: square.x }) }).sub(
      a.x.mul(square.y).add(a.y.mul(square.x)),
    ),
  );
  const correction = first.mul(rest).mul(rest.mul(0.375).add(0.5));
  const root = df64_quickTwoSum({ a: first, b: correction }).mul(rootScaleRoot(scale));
  return unlessPastRange(rest, root, first);
});
