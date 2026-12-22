import {
  abs,
  bitcastF32,
  bitcastU32,
  f32T,
  fn,
  Let,
  max,
  min,
  u32,
  type ReadonlyNode,
} from '../../ir/index.js';
import type { Pair, Word } from './pair.js';

export const DF64_RANGE = {
  factor: { below: 2 ** -33, up: 2 ** 32 },
  mix: { above: 2 ** 100, down: 2 ** -1 },
} as const;

type Bits = ReadonlyNode<'u32'>;

const SIGNIFICAND_BITS = 23;
const fieldOf = (exponent: number): number => (exponent + 127) << SIGNIFICAND_BITS;
const EXPONENT = 0x7f800000;
const LEAST_POWER = fieldOf(-126);
const MOST_POWER = fieldOf(126);

// Why: the powers of two from 2^-126 to 2^126 are the ones whose reciprocal is a normal f32 too.
const powerOf = (x: Word): Bits =>
  Let(max(min(bitcastU32(x).bitAnd(EXPONENT), u32(MOST_POWER)), u32(LEAST_POWER)));
const inverseOf = (power: Bits): Bits => Let(u32(2 * fieldOf(0)).sub(power));

export interface UnitScale {
  readonly down: Word;
  readonly up: Word;
}
export const unitScale = (x: Word): UnitScale => {
  const power = powerOf(x);
  return { down: Let(bitcastF32(inverseOf(power))), up: Let(bitcastF32(power)) };
};

// Why: the power of two of a quotient can leave the range where the quotient does not, so it goes in as
// two powers of nearly the same size.
export function quotientScale(dividend: Word, divisor: Word) {
  const above = powerOf(dividend);
  const below = inverseOf(powerOf(divisor));
  const power = Let(above.add(below));
  const half = Let(power.shr(1).bitAnd(EXPONENT));
  return {
    dividend: bitcastF32(inverseOf(above)),
    divisor: bitcastF32(below),
    back: [Let(bitcastF32(half)), Let(bitcastF32(power.sub(half)))] as const,
  };
}

// Why: only an even power of two has a root that is a power of two.
export function rootScale(radicand: Word) {
  const evenPower = Let(min(bitcastU32(abs(radicand)).shr(24), u32(126)).shl(24));
  const root = Let(evenPower.shr(1));
  return {
    radicand: Let(bitcastF32(u32(fieldOf(126)).sub(evenPower))),
    root: bitcastF32(root.add(fieldOf(-63))),
    inverseRoot: bitcastF32(u32(fieldOf(63)).sub(root)),
  };
}

export const df64_mixScale = fn('df64_mixScale', { a: f32T, b: f32T }, (p) =>
  max(abs(p.a), abs(p.b)).gt(DF64_RANGE.mix.above).select(DF64_RANGE.mix.down, 1.0),
);

export const mixUnscale = (scale: Word): Word => scale.lt(1.0).select(1 / DF64_RANGE.mix.down, 1.0);

// Why: the low part of a tiny factor is subnormal, and a device that flushes loses it. The bound times
// the scale is a half, so the scaled product of a tiny factor and any other does not overflow.
export const isTinyFactor = (a: Word): ReadonlyNode<'bool'> => abs(a).lt(DF64_RANGE.factor.below);

export function factorScales(a: Word, b: Word) {
  const { up } = DF64_RANGE.factor;
  const [tinyA, tinyB] = [Let(isTinyFactor(a)), Let(isTinyFactor(b))];
  const back = Let(tinyA.select(1 / up, 1.0).mul(tinyB.select(1 / up, 1.0)));
  return {
    a: tinyA.select<'f32'>(up, 1.0),
    b: tinyB.select<'f32'>(up, 1.0),
    back: (x: Pair): Pair => x.mul(back),
  };
}
