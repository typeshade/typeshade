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
  f32T,
  vec2fT,
  f64GuardOne,
  type ReadonlyNode,
} from '../../ir/index.js';
import { scaledBack, unlessPastRange } from './past-range.js';
import {
  df64_quotientScale,
  df64_rootScale,
  DF64_RANGE,
  isTinyFactor,
  rootUnscale,
} from './range.js';

export const one = f64GuardOne() as ReadonlyNode<'f32'>;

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

const { up: UP } = DF64_RANGE.factor;

export const df64_twoProd = fn('df64_twoProd', { a: f32T, b: f32T }, (p) => {
  const tinyA = Let(isTinyFactor(p.a));
  const tinyB = Let(isTinyFactor(p.b));
  const a = Let(p.a.mul(tinyA.select(UP, 1.0)));
  const b = Let(p.b.mul(tinyB.select(UP, 1.0)));
  const prod = Let(a.mul(b));
  const aS = Let(df64_split({ a }));
  const bS = Let(df64_split({ a: b }));
  const e = Let(
    aS.x.mul(bS.x).sub(prod).add(aS.x.mul(bS.y)).add(aS.y.mul(bS.x)).add(aS.y.mul(bS.y)),
  );
  const back = Let(tinyA.select(1 / UP, 1.0).mul(tinyB.select(1 / UP, 1.0)));
  return vec2(prod, e).mul(back);
});

export const df64_twoSqr = fn('df64_twoSqr', { a: f32T }, (p) => {
  const tiny = Let(isTinyFactor(p.a));
  const a = Let(p.a.mul(tiny.select(UP, 1.0)));
  const prod = Let(a.mul(a));
  const aS = Let(df64_split({ a }));
  const e = Let(
    aS.x
      .mul(aS.x)
      .sub(prod)
      .mul(one)
      .add(aS.x.mul(aS.y).mul(2.0).mul(one))
      .add(aS.y.mul(aS.y).mul(one)),
  );
  return vec2(prod, e).mul(tiny.select(1 / UP ** 2, 1.0));
});

type P = ReadonlyNode<'vec2<f32>'>;
type F = ReadonlyNode<'f32'>;
type TwoProd = (args: { a: F; b: F }) => P;

interface Raw {
  readonly first: F;
  readonly pair: P;
}

const sumOf = (a: P, b: P): Raw => {
  const s = Var(df64_twoSum({ a: a.x, b: b.x }));
  const first = Let(s.x);
  const t = Let(df64_twoSum({ a: a.y, b: b.y }));
  s.y.assign(s.y.add(t.x));
  s.assign(df64_quickTwoSum({ a: s.x, b: s.y }));
  s.y.assign(s.y.add(t.y));
  return { first, pair: Let(df64_quickTwoSum({ a: s.x, b: s.y })) };
};

const productOf = (a: P, b: P): Raw => {
  const prod = Var(df64_twoProd({ a: a.x, b: b.x }));
  const first = Let(prod.x);
  prod.y.assign(prod.y.add(a.x.mul(b.y)));
  prod.assign(df64_quickTwoSum({ a: prod.x, b: prod.y }));
  prod.y.assign(prod.y.add(a.y.mul(b.x)));
  return { first, pair: Let(df64_quickTwoSum({ a: prod.x, b: prod.y })) };
};

const squareOf = (a: P): Raw => {
  const prod = Var(df64_twoSqr({ a: a.x }));
  const first = Let(prod.x);
  prod.y.assign(prod.y.add(a.x.mul(a.y).mul(2.0)));
  return { first, pair: Let(df64_quickTwoSum({ a: prod.x, b: prod.y })) };
};

// Why: the integer transforms read an infinity as 2^128, so a residual can bring one back into range,
// and the last sum can leave the range where the first word is in it.
const checked = ({ first, pair }: Raw): P => unlessPastRange([first, pair.x], pair, first.mul(2.0));

export const df64_add = fn('df64_add', { a: vec2fT, b: vec2fT }, (p) => checked(sumOf(p.a, p.b)));

export const df64_sub = fn('df64_sub', { a: vec2fT, b: vec2fT }, (p) =>
  df64_add({ a: p.a, b: p.b.neg() }),
);

export const df64_mul = fn('df64_mul', { a: vec2fT, b: vec2fT }, (p) =>
  checked(productOf(p.a, p.b)),
);

export const df64_sqr = fn('df64_sqr', { a: vec2fT }, (p) => checked(squareOf(p.a)));

export const df64_addInRange = fn(
  'df64_addInRange',
  { a: vec2fT, b: vec2fT },
  (p) => sumOf(p.a, p.b).pair,
);

export const df64_mulInRange = fn(
  'df64_mulInRange',
  { a: vec2fT, b: vec2fT },
  (p) => productOf(p.a, p.b).pair,
);

export const quotientOf = (dividend: P, divisor: P, unit: F, twoProd: TwoProd): P => {
  const scale = Let(df64_quotientScale({ a: dividend.x, b: divisor.x }));
  const a = Let(dividend.mul(scale.x));
  const b = Let(divisor.mul(scale.y));
  const xn = Let(unit.div(b.x));
  const yn = Let(a.mul(xn));
  const diff = Let(df64_addInRange({ a, b: df64_mulInRange({ a: b, b: yn }).neg() }).x);
  const prod = Let(twoProd({ a: xn, b: diff }));
  const corrected = Let(df64_addInRange({ a: yn, b: prod }));
  return scaledBack(unlessPastRange([diff, yn.x], corrected, yn.x), scale.z);
};

export const rootOf = (radicand: P, unit: F, twoProd: TwoProd, squared: (a: F) => P): P => {
  const scale = Let(df64_rootScale({ a: radicand.x }));
  const a = Let(radicand.mul(scale));
  const root = Let(sqrt(a.x));
  const x = Let(unit.div(root));
  const yn = Let(a.x.mul(x));
  const ynSqr = Let(squared(yn));
  const diff = Let(df64_addInRange({ a, b: ynSqr.neg() }).x);
  const prod = Let(twoProd({ a: x.mul(0.5), b: diff }));
  const res = Let(df64_addInRange({ a: vec2(yn, 0.0), b: prod }).mul(rootUnscale(scale)));
  return radicand.x.eq(0.0).select(vec2(0.0, 0.0), unlessPastRange([root], res, root));
};

export const df64_div = fn('df64_div', { a: vec2fT, b: vec2fT }, (p) =>
  quotientOf(p.a, p.b, one, df64_twoProd),
);

export const df64_sqrt = fn(
  'df64_sqrt',
  { a: vec2fT },
  (p) => rootOf(p.a, one, df64_twoProd, (a) => df64_twoSqr({ a }).mul(one)),
  { lintDisable: ['no-float-eq'] }, // exact ==0 zero-guard, not a tolerance bug
);
