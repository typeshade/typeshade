import { bitcastF32, bitcastU32, f32, i32, Let, min, u32 } from '../../ir/index.js';
import type { Word } from '../df64-lib/pair.js';
import { exponentOf, MAGNITUDE, powerOfTwo, toBiased, type Bits, type Int } from './fixed-point.js';

const WHOLE_BITS = 23;
const SIGN_AND_MANTISSA = 0x807fffff;
const WHOLE_EXPONENT = toBiased(WHOLE_BITS) * 2 ** WHOLE_BITS;
const LARGEST_EXPONENT = 254;

export const UNIT_EXPONENT = toBiased(WHOLE_BITS);

export interface Factor {
  readonly whole: Word;
  readonly exponent: Int;
  readonly size: Bits;
}

export function factorOf(x: Word): Factor {
  const bits = Let(bitcastU32(x));
  const size = Let(bits.bitAnd(MAGNITUDE));
  const exponent = Let(exponentOf(size));
  const whole = bitcastF32(bits.bitAnd(u32(SIGN_AND_MANTISSA)).bitOr(u32(WHOLE_EXPONENT)));
  return { whole: Let(exponent.gt(0).select(whole, f32(0))), exponent, size };
}

export function inUnitsOf({ exponent }: Factor, low: Word): Word {
  const inverse = min(i32(toBiased(UNIT_EXPONENT)).sub(exponent), i32(LARGEST_EXPONENT));
  return Let(low.mul(powerOfTwo(inverse)));
}
