import {
  abs,
  bitcastU32,
  fn,
  If,
  Let,
  log,
  log2,
  Return,
  toF32,
  toI32,
  u32,
  vec2,
  vec2fT,
  vec3,
} from '../../ir/index.js';
import {
  df64_add,
  df64_addInRange,
  df64_div,
  df64_mulInRange,
  df64_sqrInRange,
} from './arithmetic.js';
import { df64_ldexp } from './exponential.js';
import { pair, widened, word, type Pair, type Word } from './pair.js';
import { df64_plusSmallProduct, powerSeries } from './series.js';

const SQRT_HALF_BITS = 0x3f3504f3;
const LEAST_NORMAL_BITS = 0x00800000;
const INFINITY_BITS = 0x7f800000;
const NEAR_ZERO = 0.165;

const df64_logRatio = fn('df64_logRatio', { minus: vec2fT, plus: vec2fT }, ({ minus, plus }) => {
  const s = Let(df64_div({ a: minus, b: plus }));
  const z = Let(df64_sqrInRange({ a: s }));
  const series = powerSeries(
    z,
    [3, 5, 7, 9].map((n) => pair(2 / n)),
    [11, 13, 15, 17, 19].map((n) => word(2 / n)),
  );
  return df64_plusSmallProduct({
    c: s.mul(2),
    a: df64_mulInRange({ a: z, b: s }),
    b: series,
  });
});

const df64_logParts = fn('df64_logParts', { a: vec2fT }, ({ a }) => {
  const k = Let(toI32(bitcastU32(a.x)).sub(SQRT_HALF_BITS).shr(u32(23)));
  const m = Let(df64_ldexp({ a, e: k.neg() }));
  const near1 = Let(
    df64_logRatio({
      minus: df64_addInRange({ a: m, b: pair(-1) }),
      plus: df64_addInRange({ a: m, b: pair(1) }),
    }),
  );
  return vec3(near1.x, near1.y, toF32(k));
});

const whereNormal = (x: Word, value: Pair, otherwise: Word): Pair =>
  bitcastU32(x)
    .sub(LEAST_NORMAL_BITS)
    .lt(u32(INFINITY_BITS - LEAST_NORMAL_BITS))
    .select(value, widened(otherwise));

const logOfScaled = (a: Pair, doublings: number): Pair => {
  const parts = Let(df64_logParts({ a }));
  const powers = df64_mulInRange({
    a: pair(Math.LN2),
    b: widened(parts.z.add(doublings)),
  });
  return whereNormal(a.x, df64_addInRange({ a: powers, b: vec2(parts.x, parts.y) }), log(a.x));
};

export const df64_log = fn('df64_log', { a: vec2fT }, ({ a }) => logOfScaled(a, 0));

export const df64_log2 = fn('df64_log2', { a: vec2fT }, ({ a }) => {
  const parts = Let(df64_logParts({ a }));
  const near1 = df64_mulInRange({ a: vec2(parts.x, parts.y), b: pair(Math.LOG2E) });
  return whereNormal(a.x, df64_addInRange({ a: widened(parts.z), b: near1 }), log2(a.x));
});

export const df64_log1pOfDouble = fn('df64_log1pOfDouble', { half: vec2fT }, ({ half }) => {
  If(abs(half.x).lt(NEAR_ZERO), () => {
    Return(df64_logRatio({ minus: half, plus: df64_addInRange({ a: half, b: pair(1) }) }));
  });
  return logOfScaled(Let(df64_add({ a: half, b: pair(0.5) })), 1);
});
