// Why: the guarded EFT formulation is luma.gl's (via DSFUN90, the CUDA SDK dsadd/dsmul and
// Thall's twoSum / quickTwoSum / Veltkamp split / twoProd). WGSL §15.7.5 permits reassociation
// and fusion, Metal defaults to fast-math, and ANGLE's D3D compiler reassociates, and neither
// WGSL nor GLSL ES 3.00 has a `precise` qualifier. Each error term of twoSum, quickTwoSum and the
// Veltkamp split carries one guard factor, a runtime-opaque 1.0 (the `f64Guard` texel fetch).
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
  f32T,
  vec2fT,
  f64GuardOne,
  type ReadonlyNode,
} from '../../ir/index.js';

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

export const df64_split = fn('df64_split', { a: f32T }, (p) => {
  const t = Let(p.a.mul(one.mul(4097.0)));
  const hi = Let(t.mul(one).sub(t.sub(p.a)));
  const lo = Let(p.a.mul(one).sub(hi));
  return vec2(hi, lo);
});

export const df64_twoProd = fn('df64_twoProd', { a: f32T, b: f32T }, (p) => {
  const prod = Let(p.a.mul(p.b));
  const aS = Let(df64_split({ a: p.a }));
  const bS = Let(df64_split({ a: p.b }));
  const e = Let(
    aS.x.mul(bS.x).sub(prod).add(aS.x.mul(bS.y)).add(aS.y.mul(bS.x)).add(aS.y.mul(bS.y)),
  );
  return vec2(prod, e);
});

export const df64_twoSqr = fn('df64_twoSqr', { a: f32T }, (p) => {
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

export const df64_add = fn('df64_add', { a: vec2fT, b: vec2fT }, (p) => {
  const s = Var(df64_twoSum({ a: p.a.x, b: p.b.x }));
  const t = Let(df64_twoSum({ a: p.a.y, b: p.b.y }));
  s.y.assign(s.y.add(t.x));
  s.assign(df64_quickTwoSum({ a: s.x, b: s.y }));
  s.y.assign(s.y.add(t.y));
  s.assign(df64_quickTwoSum({ a: s.x, b: s.y }));
  return s;
});

export const df64_sub = fn('df64_sub', { a: vec2fT, b: vec2fT }, (p) =>
  df64_add({ a: p.a, b: p.b.neg() }),
);

export const df64_mul = fn('df64_mul', { a: vec2fT, b: vec2fT }, (p) => {
  const prod = Var(df64_twoProd({ a: p.a.x, b: p.b.x }));
  prod.y.assign(prod.y.add(p.a.x.mul(p.b.y)));
  prod.assign(df64_quickTwoSum({ a: prod.x, b: prod.y }));
  prod.y.assign(prod.y.add(p.a.y.mul(p.b.x)));
  return df64_quickTwoSum({ a: prod.x, b: prod.y });
});

export const df64_sqr = fn('df64_sqr', { a: vec2fT }, (p) => {
  const prod = Var(df64_twoSqr({ a: p.a.x }));
  prod.y.assign(prod.y.add(p.a.x.mul(p.a.y).mul(2.0)));
  return df64_quickTwoSum({ a: prod.x, b: prod.y });
});

export const df64_div = fn('df64_div', { a: vec2fT, b: vec2fT }, (p) => {
  const xn = Let(one.div(p.b.x));
  const yn = Let(p.a.mul(xn));
  const diff = Let(df64_sub({ a: p.a, b: df64_mul({ a: p.b, b: yn }) }).x);
  const prod = Let(df64_twoProd({ a: xn, b: diff }));
  return df64_add({ a: yn, b: prod });
});

export const df64_sqrt = fn(
  'df64_sqrt',
  { a: vec2fT },
  (p) => {
    const x = Let(one.div(sqrt(p.a.x)));
    const yn = Let(p.a.x.mul(x));
    const ynSqr = Let(df64_twoSqr({ a: yn }).mul(one));
    const diff = Let(df64_sub({ a: p.a, b: ynSqr }).x);
    const prod = Let(df64_twoProd({ a: x.mul(0.5), b: diff }));
    const res = Let(df64_add({ a: vec2(yn, 0.0), b: prod }));
    return p.a.x.eq(0.0).select(vec2(0.0, 0.0), res);
  },
  { lintDisable: ['no-float-eq'] }, // exact ==0 zero-guard, not a tolerance bug
);
