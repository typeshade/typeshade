import {
  bitcastU32,
  floor,
  fn,
  i32,
  i32T,
  Let,
  toI32,
  u32,
  vec2,
  vec2fT,
  vec3fT,
  type ReadonlyNode,
} from '../../ir/index.js';
import { df64_reduce } from './argument-reduction.js';
import { df64_addInRange, df64_div, df64_mulInRange, df64_sqrInRange } from './arithmetic.js';
import { df64_abs, df64_gt } from './compare.js';
import { pair, widened, word, type Pair, type Word } from './pair.js';
import { INFINITY_BITS } from './past-range.js';
import { unitScale } from './range.js';
import { df64_plusSmallProduct, inverseFactorial, powerSeries } from './series.js';

const taylor = (n: number): number => (n % 4 < 2 ? 1 : -1) * inverseFactorial(n);

export const df64_sinReduced = fn(
  'df64_sinReduced',
  { angle: vec3fT, quarters: i32T },
  ({ angle, quarters }) => {
    const turn = Let(toI32(angle.z).add(quarters));
    const even = Let(turn.bitAnd(1).eq(0));
    const r = Let(vec2(angle.x, angle.y));
    const z = Let(df64_sqrInRange({ a: r }));
    const series = powerSeries(
      z,
      [3, 5, 7, 9].map((n) => Let(even.select(pair(taylor(n)), pair(taylor(n - 1))))),
      [11, 13, 15, 17].map((n) => Let(even.select(word(taylor(n)), word(taylor(n - 1))))),
    );
    const first = Let(even.select(r, pair(1)));
    const a = df64_mulInRange({ a: z, b: first });
    const value = Let(df64_plusSmallProduct({ c: first, a, b: series }));
    return turn.bitAnd(2).eq(0).select(value, value.neg());
  },
);

export const df64_sin = fn('df64_sin', { a: vec2fT }, ({ a }) =>
  df64_sinReduced({ angle: df64_reduce({ a }), quarters: i32(0) }),
);
export const df64_cos = fn('df64_cos', { a: vec2fT }, ({ a }) =>
  df64_sinReduced({ angle: df64_reduce({ a }), quarters: i32(1) }),
);
export const df64_tan = fn('df64_tan', { a: vec2fT }, ({ a }) => {
  const angle = Let(df64_reduce({ a }));
  return df64_div({
    a: df64_sinReduced({ angle, quarters: i32(0) }),
    b: df64_sinReduced({ angle, quarters: i32(1) }),
  });
});

const signBit = (x: Word): ReadonlyNode<'bool'> => bitcastU32(x).shr(u32(31)).eq(1);
const isInfinity = (size: Word): ReadonlyNode<'bool'> => bitcastU32(size).eq(u32(INFINITY_BITS));
const arctangent = (n: number): number => (n % 4 === 1 ? 1 : -1) / n;

export const df64_atan2 = fn(
  'df64_atan2',
  { y: vec2fT, x: vec2fT },
  ({ y, x }) => {
    const [width, height] = [Let(df64_abs({ a: x })), Let(df64_abs({ a: y }))];
    const [isWide, isHigh] = [Let(isInfinity(width.x)), Let(isInfinity(height.x))];
    const besideInfinity = Let(isWide.or(isHigh).select(0, 1));
    const across = Let(isWide.select(pair(1), width.mul(besideInfinity)));
    const up = Let(isHigh.select(pair(1), height.mul(besideInfinity)));
    const steep = Let(df64_gt({ a: up, b: across }));
    const [least, most] = [Let(steep.select(across, up)), Let(steep.select(up, across))];
    const { down } = unitScale(most.x);
    const [a, b] = [Let(least.mul(down)), Let(most.mul(down))];
    const fourths = Let(floor(a.x.div(b.x).mul(4).add(0.5)));
    const near = Let(widened(fourths.mul(0.25)));
    const t = Let(
      df64_div({
        a: df64_addInRange({ a, b: df64_mulInRange({ a: b, b: near }).neg() }),
        b: df64_addInRange({ a: b, b: df64_mulInRange({ a, b: near }) }),
      }),
    );
    const z = Let(df64_sqrInRange({ a: t }));
    const series = powerSeries(
      z,
      [3, 5, 7].map((n) => pair(arctangent(n))),
      [9, 11, 13, 15, 17].map((n) => word(arctangent(n))),
    );
    const fine = df64_plusSmallProduct({
      c: t,
      a: df64_mulInRange({ a: z, b: t }),
      b: series,
    });
    const coarse = [1, 2, 3, 4].reduce(
      (rest: Pair, k) => Let(fourths.eq(k).select(pair(Math.atan(k / 4)), rest)),
      pair(0),
    );
    const isOrigin = a.x.add(b.x).eq(0);
    const angle = Let(isOrigin.select(pair(0), Let(df64_addInRange({ a: coarse, b: fine }))));
    const back = Let(signBit(x.x));
    const base = steep.select(pair(Math.PI / 2), back.select(pair(Math.PI), pair(0)));
    const outward = steep.select(back, back.not());
    const turned = Let(df64_addInRange({ a: base, b: outward.select(angle, angle.neg()) }));
    return signBit(y.x).select(turned.neg(), turned);
  },
  { lintDisable: ['no-float-eq'] },
);
