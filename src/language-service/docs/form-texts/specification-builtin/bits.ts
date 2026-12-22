import type { FormTexts } from '../types.js';
import { merged, shaped, triple } from './shapes.js';

const bitwise = (name: string, param: string, returns: string): FormTexts =>
  triple(name, 'iu32', ['value'], { params: [param], returns });

const OFFSET_COUNT = [
  'The index of the lowest bit to use, a `u32`. WGSL clamps a value above 32 to 32.',
  'The count of bits to use, a `u32`. WGSL clamps it so that `offset` plus `count` is at most 32. In WGSL, a constant sum above 32 is a shader-creation error.',
];

const extract = {
  params: ['The value to extract bits from.', ...OFFSET_COUNT],
  returns:
    'The `count` bits of `e` that start at bit `offset`, moved to the low bits. For a signed `e` the top extracted bit is copied upward.',
};

const insert = {
  params: [
    'The value that receives the bits.',
    'The value whose low `count` bits go into `e`.',
    ...OFFSET_COUNT,
  ],
  returns:
    '`e` with its `count` bits from bit `offset` replaced by the low `count` bits of `newbits`.',
};

const exponent = {
  vec: 'The exponent: the power of 2 to scale by. It is an integer vector of the size of `x`: `vec2i`, `vec3i` or `vec4i`.',
  scalar: 'The exponent: the power of 2 to scale by. It is an `i32`.',
  generic:
    'The exponent: the power of 2 to scale by. It is an `i32`, or an `i32` vector of the size of `x`.',
};

const SCALE = 'The value to scale.';
const SCALED = '`x` times 2 raised to the power of `e`.';

export const BIT_FORM_TEXTS: FormTexts = merged(
  bitwise(
    'countOneBits',
    'The value whose 1 bits to count.',
    'The count of the bits of `value` that are 1.',
  ),
  bitwise(
    'reverseBits',
    'The value whose bits to reverse.',
    '`value` with its bits in the opposite order: bit 0 swaps with bit 31.',
  ),
  bitwise(
    'countLeadingZeros',
    'The value whose leading 0 bits to count.',
    'The count of 0 bits from the most significant bit down to the first 1 bit. It is 32 for 0.',
  ),
  bitwise(
    'countTrailingZeros',
    'The value whose trailing 0 bits to count.',
    'The count of 0 bits from bit 0 up to the first 1 bit. It is 32 for 0.',
  ),
  bitwise(
    'firstLeadingBit',
    'The value whose most significant bit to find.',
    'For an unsigned `value`: the index of its most significant 1 bit, or `0xffffffff` for 0. For a signed `value`: the index of the most significant bit that differs from the sign bit, or -1 for 0 and -1.',
  ),
  bitwise(
    'firstTrailingBit',
    'The value whose least significant 1 bit to find.',
    'The index of the least significant 1 bit of `value`. It is all ones for 0: `0xffffffff` for a `u32`, and -1 for an `i32`.',
  ),
  {
    'fn extractBits<N: num, T: iu32>(vec<N, T>, u32, u32) -> vec<N, T>': shaped(
      { kind: 'vec', domain: 'iu32', names: ['e', 'offset', 'count'], fixed: [1, 2] },
      extract,
    ),
    'fn extractBits<T: iu32>(T, u32, u32) -> T': shaped(
      { kind: 'scalar', domain: 'iu32', names: ['e', 'offset', 'count'], fixed: [1, 2] },
      extract,
    ),
    'extractBits(T, number, number)': shaped(
      { kind: 'generic', domain: 'iu32', names: ['e', 'offset', 'count'], fixed: [1, 2] },
      extract,
    ),
    'fn insertBits<N: num, T: iu32>(vec<N, T>, vec<N, T>, u32, u32) -> vec<N, T>': shaped(
      { kind: 'vec', domain: 'iu32', names: ['e', 'newbits', 'offset', 'count'], fixed: [2, 3] },
      insert,
    ),
    'fn insertBits<T: iu32>(T, T, u32, u32) -> T': shaped(
      { kind: 'scalar', domain: 'iu32', names: ['e', 'newbits', 'offset', 'count'], fixed: [2, 3] },
      insert,
    ),
    'insertBits(T, T, number, number)': shaped(
      {
        kind: 'generic',
        domain: 'iu32',
        names: ['e', 'newbits', 'offset', 'count'],
        fixed: [2, 3],
      },
      insert,
    ),
    'fn ldexp<N: num, T: f32_f16, U: i32>(vec<N, T>, vec<N, U>) -> vec<N, T>': shaped(
      { kind: 'vec', domain: 'f32_f16', names: ['x', 'e'], fixed: [1], f64: true },
      { params: [SCALE, exponent.vec], returns: SCALED },
    ),
    'fn ldexp<T: f32_f16, U: i32>(T, U) -> T': {
      ...shaped(
        { kind: 'scalar', domain: 'f32_f16', names: ['x', 'e'], fixed: [1], f64: true },
        { params: [SCALE, exponent.scalar], returns: SCALED },
      ),
      typeParams: {
        X: 'The scalar type of `x`: `f32` or `f64`.',
        E: 'The scalar type of `e`: `i32`.',
      },
    },
    'ldexp(T, Numeric)': shaped(
      { kind: 'generic', domain: 'f32_f16', names: ['x', 'e'], fixed: [1], f64: true },
      { params: [SCALE, exponent.generic], returns: SCALED },
    ),
  },
);
