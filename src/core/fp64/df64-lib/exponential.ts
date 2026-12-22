import {
  abs,
  bitcastF32,
  exp,
  exp2,
  f32,
  floor,
  fn,
  i32,
  i32T,
  Let,
  max,
  min,
  toI32,
  toU32,
  vec2,
  vec2fT,
  vec3,
  type ReadonlyNode,
} from '../../ir/index.js';
import {
  df64_addInRange,
  df64_mulInRange,
  df64_quickTwoSum,
  df64_sqrInRange,
  df64_twoSum,
} from './arithmetic.js';
import { pair, widened, word, type Pair, type Word } from './pair.js';
import { unlessPastRange } from './past-range.js';
import { df64_plusSmallProduct, inverseFactorial, powerSeries } from './series.js';

const powerOfTwo = (e: ReadonlyNode<'i32'>): Word => bitcastF32(toU32(e.add(127)).shl(23));

export const df64_ldexp = fn('df64_ldexp', { a: vec2fT, e: i32T }, ({ a, e }) => {
  const whole = Let(max(min(e, i32(252)), i32(-252)));
  const half = Let(whole.shr(1));
  const scaled = Let(a.mul(powerOfTwo(half)).mul(powerOfTwo(whole.sub(half))));
  return unlessPastRange(scaled, scaled.x);
});

// Why: the first two words have 15 bits, so their products with an exponent of an f32 are exact.
export const LN2_WORDS = [0.693145751953125, 1.4285906217992306e-6, 1.619850954759361e-11] as const;

const df64_expm1Near0 = fn('df64_expm1Near0', { r: vec2fT }, ({ r }) => {
  const series = powerSeries(
    r,
    [2, 3, 4, 5, 6, 7].map((n) => pair(inverseFactorial(n))),
    [8, 9, 10, 11, 12].map((n) => word(inverseFactorial(n))),
  );
  return df64_plusSmallProduct({ c: r, a: df64_sqrInRange({ a: r }), b: series });
});

const nearestExponent = (x: Word): Word => Let(floor(max(min(x, 150), -150).add(0.5)));

const df64_expParts = fn('df64_expParts', { a: vec2fT }, ({ a }) => {
  const k = nearestExponent(a.x.mul(word(Math.LOG2E)));
  const [first, second, third] = LN2_WORDS;
  const near = Let(df64_twoSum({ a: a.x.sub(k.mul(first)), b: a.y }));
  const rest = df64_quickTwoSum({ a: k.mul(-second), b: k.mul(-third) });
  const m = Let(df64_expm1Near0({ r: df64_addInRange({ a: near, b: rest }) }));
  return vec3(m.x, m.y, k);
});

const onePlus = (m: { readonly x: Word; readonly y: Word }): Pair => {
  const sum = Let(df64_quickTwoSum({ a: f32(1), b: m.x }));
  return df64_quickTwoSum({ a: sum.x, b: sum.y.add(m.y) });
};

const LEAST_PAST_EXP = 104;

export const df64_exp = fn('df64_exp', { a: vec2fT }, ({ a }) => {
  const parts = Let(df64_expParts({ a }));
  const value = df64_ldexp({ a: onePlus(parts), e: toI32(parts.z) });
  return abs(a.x)
    .lt(LEAST_PAST_EXP)
    .select(value, widened(exp(a.x)));
});

export const df64_exp2 = fn('df64_exp2', { a: vec2fT }, ({ a }) => {
  const k = nearestExponent(a.x);
  const r = df64_mulInRange({
    a: df64_twoSum({ a: a.x.sub(k), b: a.y }),
    b: pair(Math.LN2),
  });
  const value = df64_ldexp({
    a: onePlus(Let(df64_expm1Near0({ r }))),
    e: toI32(k),
  });
  return abs(a.x)
    .lt(150)
    .select(value, widened(exp2(a.x)));
});

export const df64_halfExpm1 = fn(
  'df64_halfExpm1',
  { a: vec2fT },
  ({ a }) => {
    const parts = Let(df64_expParts({ a }));
    const half = Let(df64_ldexp({ a: onePlus(parts), e: toI32(parts.z).sub(1) }));
    const value = parts.z
      .eq(0)
      .select(vec2(parts.x, parts.y).mul(0.5), df64_addInRange({ a: half, b: pair(-0.5) }));
    const near = unlessPastRange(value, exp(a.x));
    return a.x.lt(-LEAST_PAST_EXP).select(pair(-0.5), near);
  },
  { lintDisable: ['no-float-eq'] },
);
