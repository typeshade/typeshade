import type { DocTexts } from '../../types.js';

export const BITS_TEXTS: DocTexts = {
  bitcast:
    'Reads the 32 bits of `e` as another type, each component of a vector the same way: `bitcast<u32>(x)` on an `f32`, `bitcast<f32>(x)` on a `u32`, `bitcast<vec4u>(v)` on a `vec4` and `bitcast<vec4>(w)` on a `vec4u`, `floatBitsToUint` / `uintBitsToFloat` on GLSL ES 3.00. It reinterprets, it does not convert; `u32(x)` is the conversion. A NaN or subnormal bit pattern has no portable answer, so keep an integer word in a `storage<array<u32>>` or `storage<array<vec4u>>` binding, not in the bits of an `f32`.',
  countOneBits:
    'The number of 1 bits in each component of `value`, a `u32` or `i32` (or vector of them). A `_popcnt` helper on GLSL ES 3.00, which has no bit builtins.',
  reverseBits:
    'Reverses the 32 bits of each component of `value`, a `u32` or `i32` (or vector of them). A `_brev` helper on GLSL ES 3.00.',
  countLeadingZeros:
    'The number of leading 0 bits in each component of `value`, a `u32` or `i32` (32 for zero). A `_clz` helper on GLSL ES 3.00.',
  countTrailingZeros:
    'The number of trailing 0 bits in each component of `value`, a `u32` or `i32` (32 for zero). A `_ctz` helper on GLSL ES 3.00.',
  firstLeadingBit:
    'The position of the most significant 1 bit of `value`, a `u32` (0xffffffff for zero), or of the most significant bit that differs from the sign bit of `value`, an `i32` (-1 for 0 and -1). A `_msb` helper on GLSL ES 3.00.',
  firstTrailingBit:
    'The position of the least significant 1 bit of `value`, a `u32` or `i32`, or all ones (0xffffffff / -1) for zero. A `_lsb` helper on GLSL ES 3.00.',
  extractBits:
    'Extracts `count` bits of `e` starting at bit `offset`, sign-extended for an `i32`; the offset and count are clamped to the 32 bits as WGSL specifies. On GLSL ES 3.00, shifts and a mask for a constant `offset` and `count`, and a `_xbits` helper for others.',
  insertBits:
    'Inserts the low `count` bits of `newbits` into `e` at bit `offset`; the offset and count are clamped to the 32 bits as WGSL specifies. A `_ibits` helper on GLSL ES 3.00.',
};
