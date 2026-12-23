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
  vec2,
  inverseSqrt,
  bitcastU32,
  bitcastF32,
  f32,
  f32T,
  vec2fT,
  f64GuardOne,
} from '../../ir/index.js';
import type { Pair, Word, Words } from './pair.js';
import { ONE_STEP_PAST, scaledBack, unlessPastRange } from './past-range.js';
import { quotientScale, rootScale, unitScale } from './range.js';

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
export const SPLIT_MASK = 0xfffff000;

export const df64_split = fn('df64_split', { a: f32T }, (p) => {
  const hi = Let(bitcastF32(bitcastU32(p.a).bitAnd(SPLIT_MASK)));
  const lo = Let(p.a.mul(one).sub(hi));
  return vec2(hi, lo);
});

const productOfParts = (prod: Word, a: Words, b: Words): Pair =>
  vec2(prod, Let(a.x.mul(b.x).sub(prod).add(a.x.mul(b.y)).add(a.y.mul(b.x)).add(a.y.mul(b.y))));

export const df64_twoProdInRange = fn('df64_twoProdInRange', { a: f32T, b: f32T }, ({ a, b }) =>
  productOfParts(Let(a.mul(b)), Let(df64_split({ a })), Let(df64_split({ a: b }))),
);

export const df64_twoSqrInRange = fn('df64_twoSqrInRange', { a: f32T }, (p) => {
  const prod = Let(p.a.mul(p.a));
  const aS = Let(df64_split({ a: p.a }));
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

// Why: a device that flushes subnormals loses the low part of a tiny factor. So the second factor takes
// the power of two of the first, and is as large as the product. Where the product is tiny too, the high
// part is read back from the lost low part, and the product keeps its high word.
export const df64_twoProd = fn('df64_twoProd', { a: f32T, b: f32T }, (p) => {
  const { down, up } = unitScale(p.a);
  const [a, b] = [Let(p.a.mul(down)), Let(p.b.mul(up))];
  const low = Let(df64_split({ a: b }).y);
  return productOfParts(Let(a.mul(b)), Let(df64_split({ a })), { x: Let(b.sub(low)), y: low });
});

export const df64_addInRange = fn('df64_addInRange', { a: vec2fT, b: vec2fT }, ({ a, b }) => {
  const sum = Let(df64_twoSum({ a: a.x, b: b.x }));
  const low = Let(df64_twoSum({ a: a.y, b: b.y }));
  const near = Let(df64_quickTwoSum({ a: sum.x, b: sum.y.add(low.x) }));
  return df64_quickTwoSum({ a: near.x, b: near.y.add(low.y) });
});

export const df64_add = fn('df64_add', { a: vec2fT, b: vec2fT }, ({ a, b }) =>
  unlessPastRange(df64_addInRange({ a, b }), a.x.add(b.x).mul(ONE_STEP_PAST)),
);

export const opaqueZero = (): Word => bitcastF32(bitcastU32(f32(0)));

// Why: a driver's fast-math (Apple Metal, ANGLE over FXC) drops the loaded low word of a pair
// before an operation that cancels. A sum with a zero that the driver does not know computes the
// word again, and no test can run those drivers.
export const df64_settle = fn('df64_settle', { a: vec2fT }, ({ a }) =>
  unlessPastRange(df64_addInRange({ a, b: vec2(opaqueZero(), opaqueZero()) }), a.x),
);

export const df64_scale = fn('df64_scale', { a: vec2fT, by: f32T }, ({ a, by }) =>
  scaledBack(a, by),
);

export const df64_sub = fn('df64_sub', { a: vec2fT, b: vec2fT }, (p) =>
  df64_add({ a: p.a, b: p.b.neg() }),
);

const plusCross = (product: Pair, a: Pair, b: Pair): Pair => {
  const near = Let(df64_quickTwoSum({ a: product.x, b: product.y.add(a.x.mul(b.y)) }));
  return df64_quickTwoSum({ a: near.x, b: near.y.add(a.y.mul(b.x)) });
};

export const df64_mulInRange = fn('df64_mulInRange', { a: vec2fT, b: vec2fT }, ({ a, b }) =>
  plusCross(Let(df64_twoProdInRange({ a: a.x, b: b.x })), a, b),
);

export const df64_mul = fn('df64_mul', { a: vec2fT, b: vec2fT }, ({ a, b }) => {
  const product = Let(df64_twoProd({ a: a.x, b: b.x }));
  return unlessPastRange(plusCross(product, a, b), product.x.mul(2.0));
});

const plusTwice = (square: Pair, a: Pair): Pair =>
  df64_quickTwoSum({ a: square.x, b: square.y.add(a.x.mul(a.y).mul(2.0)) });

export const df64_sqrInRange = fn('df64_sqrInRange', { a: vec2fT }, ({ a }) =>
  plusTwice(Let(df64_twoSqrInRange({ a: a.x })), a),
);

export const df64_sqr = fn('df64_sqr', { a: vec2fT }, ({ a }) => {
  const square = Let(df64_twoSqrInRange({ a: a.x }));
  return unlessPastRange(plusTwice(square, a), square.x.mul(2.0));
});

export const df64_lessPair = fn('df64_lessPair', { a: f32T, b: vec2fT }, (p) =>
  p.a.sub(p.b.x).mul(one).sub(p.b.y),
);

// Why: WGSL lets 1 / b and inverseSqrt(a) be a few ULP off (§15.7.4), and one correction leaves the
// square of that error in the last bits. The second correction joins the first before the sum, so what
// is left of the error is rounded off, and 49 / 7 is 7 for floor too. The step from the first quotient
// to the next has a few bits, so its products with the two parts of the divisor are exact.
export const df64_div = fn('df64_div', { a: vec2fT, b: vec2fT }, (p) => {
  const scale = quotientScale(p.a.x, p.b.x);
  const a = Let(p.a.mul(scale.dividend));
  const b = Let(p.b.mul(scale.divisor));
  const inverse = Let(one.div(b.x));
  const parts = Let(df64_split({ a: b.x }));
  const timesDivisor = (x: Word): Pair =>
    productOfParts(Let(x.mul(b.x)), Let(df64_split({ a: x })), parts);
  const start = Let(a.x.mul(inverse));
  const product = Let(timesDivisor(start));
  const rest = Let(df64_twoSum({ a: a.x.sub(product.x).mul(one), b: product.y.neg() }));

  const below = rest.x.add(a.y.sub(start.mul(b.y)));
  const first = Let(start.add(below.mul(inverse)).mul(one));
  const step = Let(first.sub(start).mul(one));
  const near = Let(df64_twoSum({ a: rest.x, b: a.y.sub(first.mul(b.y)) }));
  const left = Let(near.x.sub(step.mul(parts.x)).mul(one).sub(step.mul(parts.y)).mul(one));
  const under = Let(rest.y.add(near.y));
  const second = Let(left.add(under).mul(inverse));
  const last = df64_lessPair({ a: left, b: timesDivisor(second) })
    .add(under)
    .sub(second.mul(b.y));
  const quotient = df64_quickTwoSum({ a: first, b: second.add(last.mul(inverse)) });
  const [once, again] = scale.back;
  return unlessPastRange(quotient.mul(once).mul(again), start.mul(2.0).mul(once).mul(again));
});

export const df64_sqrt = fn(
  'df64_sqrt',
  { a: vec2fT },
  (p) => {
    const scale = rootScale(p.a.x);
    const a = Let(p.a.mul(scale.radicand));
    const inverse = Let(inverseSqrt(a.x));
    const half = Let(inverse.mul(0.5));
    const first = Let(a.x.mul(inverse));
    const square = Let(df64_twoSqrInRange({ a: first }));
    const rest = Let(df64_twoSum({ a: a.x.sub(square.x).mul(one), b: square.y.neg() }));
    const left = Let(df64_twoSum({ a: rest.x, b: a.y }));
    const under = Let(rest.y.add(left.y));
    const second = Let(left.x.add(under).mul(half));
    const last = df64_lessPair({
      a: left.x,
      b: df64_twoProdInRange({ a: first.mul(2.0), b: second }),
    })
      .add(under)
      .sub(second.mul(second));
    const root = df64_quickTwoSum({ a: first, b: second.add(last.mul(half)) }).mul(scale.root);
    const infinite = p.a.x.gt(0.0).select(p.a.x, first);
    return p.a.x.eq(0.0).select(p.a, Let(unlessPastRange(root, infinite)));
  },
  { lintDisable: ['no-float-eq'] },
);

export const df64_inverseSqrt = fn('df64_inverseSqrt', { a: vec2fT }, (p) => {
  const scale = rootScale(p.a.x);
  const a = Let(p.a.mul(scale.radicand));
  const first = Let(inverseSqrt(a.x));
  const square = Let(df64_twoSqrInRange({ a: first }));
  const product = Let(df64_twoProdInRange({ a: a.x, b: square.x }));
  const low = product.y.add(a.x.mul(square.y).add(a.y.mul(square.x)));
  const rest = Let(one.sub(product.x).mul(one).sub(low));
  const correction = first.mul(rest).mul(rest.mul(0.375).add(0.5));
  const root = df64_quickTwoSum({ a: first, b: correction });
  return unlessPastRange(root.mul(scale.inverseRoot), first);
});
