import {
  abs,
  bitcastU32,
  f32,
  floor,
  fn,
  If,
  Let,
  Return,
  sin,
  toF32,
  toI32,
  toU32,
  u32,
  u32T,
  vec2fT,
  vec2u,
  vec3,
  type ReadonlyNode,
} from '../../ir/index.js';
import { df64_addInRange, df64_mulInRange, df64_quickTwoSum, df64_twoSum } from './arithmetic.js';
import { pair, word } from './pair.js';
import { isFinite } from './past-range.js';

type Bits = ReadonlyNode<'u32'>;

export const HALF_PI_WORDS = [
  1.57080078125, -4.454515874385834e-6, 6.077272018956137e-11, -1.7151245100058819e-15,
] as const;
export const LEAST_LARGE_ANGLE = 1024;

export const TWO_OVER_PI_BITS = [
  0xa2f9836e, 0x4e441529, 0xfc2757d1, 0xf534ddc0, 0xdb629599, 0x3c439041, 0xfe5163ab,
] as const;

const df64_mulHigh = fn('df64_mulHigh', { a: u32T, b: u32T }, ({ a, b }) => {
  const [ah, al] = [Let(a.shr(16)), Let(a.bitAnd(0xffff))];
  const [bh, bl] = [Let(b.shr(16)), Let(b.bitAnd(0xffff))];
  const p1 = Let(al.mul(bh));
  const p2 = Let(ah.mul(bl));
  const middle = al.mul(bl).shr(16).add(p1.bitAnd(0xffff)).add(p2.bitAnd(0xffff));
  return ah.mul(bh).add(p1.shr(16)).add(p2.shr(16)).add(middle.shr(16));
});

// Why: this is the reduction of Payne and Hanek. The bits of 2 / pi above the ones that `at`
// selects only add whole turns. The result counts quarter turns in units of 2^-62.
const df64_quarterTurns = fn('df64_quarterTurns', { bits: u32T }, ({ bits }) => {
  const exponent = Let(bits.shr(23).bitAnd(255));
  const m = Let(bits.bitAnd(0x7fffff).bitOr(0x800000));
  const at = Let(exponent.sub(24));
  let table: readonly Bits[] = [0, 0, 0, 0, ...TWO_OVER_PI_BITS].map((w) => u32(w));
  for (const step of [4, 2, 1]) {
    const far = Let(at.shr(5).bitAnd(step).ne(0));
    table = table.slice(0, table.length - step).map((w, i) => Let(far.select(table[i + step]!, w)));
  }
  const shift = Let(at.bitAnd(31));
  const [w2, w1, w0] = [0, 1, 2].map((i) =>
    Let(table[i]!.shl(shift).bitOr(table[i + 1]!.shr(1).shr(u32(31).sub(shift)))),
  );
  const middle = Let(m.mul(w1!));
  const low = Let(middle.add(df64_mulHigh({ a: m, b: w0! })));
  const carry = low.lt(middle).select(u32(1), u32(0));
  const high = m
    .mul(w2!)
    .add(df64_mulHigh({ a: m, b: w1! }))
    .add(carry);
  return exponent.ge(24).select(vec2u(high, low), vec2u(0, 0));
});

const df64_reduceLarge = fn('df64_reduceLarge', { a: vec2fT }, ({ a }) => {
  const [hi, lo] = [Let(bitcastU32(a.x)), Let(bitcastU32(a.y))];
  const h = Let(df64_quarterTurns({ bits: hi }));
  const l = Let(df64_quarterTurns({ bits: lo }));
  const apart = Let(hi.bitXor(lo).shr(31).eq(1));
  const low = Let(apart.select(h.y.sub(l.y), h.y.add(l.y)));
  const carry = Let(apart.select(h.y.lt(l.y), low.lt(h.y)).select(u32(1), u32(0)));
  const high = Let(apart.select(h.x.sub(l.x).sub(carry), h.x.add(l.x).add(carry)));
  const quarters = Let(high.add(0x20000000).shr(30));
  const rest = Let(toI32(high.sub(quarters.shl(30))));
  const middle = toU32(rest.bitAnd(0x3fff)).shl(10).bitOr(low.shr(22));
  const fraction = Let(
    df64_quickTwoSum({
      a: toF32(rest.shr(14)).mul(2 ** -16),
      b: toF32(middle).mul(2 ** -40),
    }),
  );
  const last = toF32(low.bitAnd(0x3fffff)).mul(2 ** -62);
  const r = Let(
    df64_mulInRange({
      a: df64_quickTwoSum({ a: fraction.x, b: fraction.y.add(last) }),
      b: pair(Math.PI / 2),
    }),
  );
  const reduced = vec3(r.x, r.y, toF32(quarters)).mul(a.x.lt(0).select(f32(-1), f32(1)));
  return isFinite(a.x).select(reduced, vec3(sin(a.x), 0, 0));
});

export const df64_reduce = fn('df64_reduce', { a: vec2fT }, ({ a }) => {
  If(abs(a.x).ge(LEAST_LARGE_ANGLE), () => {
    Return(df64_reduceLarge({ a }));
  });
  const quarters = Let(floor(a.x.mul(word(2 / Math.PI)).add(0.5)));
  const [first, second, third, fourth] = HALF_PI_WORDS;
  const high = Let(df64_twoSum({ a: a.x.sub(quarters.mul(first)), b: quarters.mul(-second) }));
  const low = Let(df64_twoSum({ a: a.y, b: quarters.mul(-third) }));
  const rest = df64_quickTwoSum({
    a: low.x,
    b: low.y.add(quarters.mul(-fourth)),
  });
  const r = Let(df64_addInRange({ a: high, b: rest }));
  return vec3(r.x, r.y, quarters);
});
