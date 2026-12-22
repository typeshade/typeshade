import {
  abs,
  f32T,
  floor,
  fn,
  i32T,
  Let,
  round,
  toF32,
  toI32,
  u32T,
  vec2fT,
  type ReadonlyNode,
} from '../../ir/index.js';
import { df64_quickTwoSum } from './arithmetic.js';
import { widened, type Pair } from './pair.js';
import { F32_LARGEST } from './past-range.js';

const HALF_WORD = 0x10000;

const fromHalves = (high: ReadonlyNode<string>, low: ReadonlyNode<string>): Pair =>
  df64_quickTwoSum({ a: toF32(high).mul(HALF_WORD), b: toF32(low) });

export const df64_fromI32 = fn('df64_fromI32', { a: i32T }, ({ a }) =>
  fromHalves(a.shr(16), a.bitAnd(0xffff)),
);
export const df64_fromU32 = fn('df64_fromU32', { a: u32T }, ({ a }) =>
  fromHalves(a.shr(16), a.bitAnd(0xffff)),
);

export const df64_wholeBits = fn('df64_wholeBits', { a: vec2fT }, ({ a }) => {
  const high = Let(floor(a.x.div(HALF_WORD)));
  const low = toI32(a.x.sub(high.mul(HALF_WORD)));
  return toI32(high).mul(HALF_WORD).add(low).add(toI32(a.y));
});

export const df64_narrow = fn('df64_narrow', { a: vec2fT }, ({ a }) => a.x.add(a.y));

export const df64_floor = fn(
  'df64_floor',
  { a: vec2fT },
  ({ a }) => {
    const high = Let(floor(a.x));
    return high
      .eq(a.x)
      .and(abs(high).le(F32_LARGEST))
      .select(df64_quickTwoSum({ a: high, b: floor(a.y) }), widened(high));
  },
  { lintDisable: ['no-float-eq'] },
);

export const df64_fract = fn(
  'df64_fract',
  { a: vec2fT },
  ({ a }) => {
    const high = Let(floor(a.x));
    const whole = Let(high.eq(a.x));
    const split = Let(whole.select(a.y, a.x));
    const below = Let(whole.select(floor(a.y), high));
    const rest = Let(df64_quickTwoSum({ a: below.neg(), b: split }));
    return df64_quickTwoSum({ a: rest.x, b: rest.y.add(whole.select(0, a.y)) });
  },
  { lintDisable: ['no-float-eq'] },
);

const awayFromTie = fn(
  'df64_awayFromTie',
  { whole: f32T, x: f32T, below: f32T },
  ({ whole, x, below }) =>
    abs(whole.sub(x))
      .eq(0.5)
      .and(below.ne(0))
      .select(floor(x).add(below.gt(0).select(1, 0)), whole),
  { lintDisable: ['no-float-eq'] },
);

export const df64_round = fn(
  'df64_round',
  { a: vec2fT },
  ({ a }) => {
    const whole = Let(round(a.x));
    return whole
      .eq(a.x)
      .and(abs(whole).le(F32_LARGEST))
      .select(
        df64_quickTwoSum({ a: whole, b: round(a.y) }),
        widened(awayFromTie({ whole, x: a.x, below: a.y })),
      );
  },
  { lintDisable: ['no-float-eq'] },
);
