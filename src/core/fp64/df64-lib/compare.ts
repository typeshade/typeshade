import { abs, fn, vec2, vec2fT } from '../../ir/index.js';

export const df64_lt = fn(
  'df64_lt',
  { a: vec2fT, b: vec2fT },
  (p) => p.a.x.lt(p.b.x).or(p.a.x.eq(p.b.x).and(p.a.y.lt(p.b.y))),
  { lintDisable: ['no-float-eq'] },
);
export const df64_gt = fn(
  'df64_gt',
  { a: vec2fT, b: vec2fT },
  (p) => p.a.x.gt(p.b.x).or(p.a.x.eq(p.b.x).and(p.a.y.gt(p.b.y))),
  { lintDisable: ['no-float-eq'] },
);
export const df64_le = fn(
  'df64_le',
  { a: vec2fT, b: vec2fT },
  (p) => p.a.x.lt(p.b.x).or(p.a.x.eq(p.b.x).and(p.a.y.le(p.b.y))),
  { lintDisable: ['no-float-eq'] },
);
export const df64_ge = fn(
  'df64_ge',
  { a: vec2fT, b: vec2fT },
  (p) => p.a.x.gt(p.b.x).or(p.a.x.eq(p.b.x).and(p.a.y.ge(p.b.y))),
  { lintDisable: ['no-float-eq'] },
);
export const df64_eq = fn(
  'df64_eq',
  { a: vec2fT, b: vec2fT },
  (p) => p.a.x.eq(p.b.x).and(p.a.y.eq(p.b.y)),
  { lintDisable: ['no-float-eq'] },
);
export const df64_ne = fn(
  'df64_ne',
  { a: vec2fT, b: vec2fT },
  (p) => p.a.x.ne(p.b.x).or(p.a.y.ne(p.b.y)),
  { lintDisable: ['no-float-eq'] },
);

export const df64_abs = fn('df64_abs', { a: vec2fT }, ({ a }) =>
  vec2(abs(a.x), a.x.lt(0.0).select(a.y.neg(), a.y)),
);

export const df64_min = fn('df64_min', { a: vec2fT, b: vec2fT }, (p) =>
  df64_lt({ a: p.a, b: p.b }).select(p.a, p.b),
);
export const df64_max = fn('df64_max', { a: vec2fT, b: vec2fT }, (p) =>
  df64_gt({ a: p.a, b: p.b }).select(p.a, p.b),
);
