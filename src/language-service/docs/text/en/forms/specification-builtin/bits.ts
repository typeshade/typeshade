import type { SpecificationBuiltinTexts } from '../../../form-types/specification-builtin.js';

const OFFSET_COUNT = [
  'The index of the lowest bit to use, a `u32`. WGSL clamps a value above 32 to 32.',
  'The count of bits to use, a `u32`. WGSL clamps it so that `offset` plus `count` is at most 32. In WGSL, a constant sum above 32 is a shader-creation error.',
];

export const BIT_TEXTS: SpecificationBuiltinTexts['bits'] = {
  counting: {
    countOneBits: {
      param: 'The value whose 1 bits to count.',
      returns: 'The count of the bits of `value` that are 1.',
    },
    reverseBits: {
      param: 'The value whose bits to reverse.',
      returns: '`value` with its bits in the opposite order: bit 0 swaps with bit 31.',
    },
    countLeadingZeros: {
      param: 'The value whose leading 0 bits to count.',
      returns:
        'The count of 0 bits from the most significant bit down to the first 1 bit. It is 32 for 0.',
    },
    countTrailingZeros: {
      param: 'The value whose trailing 0 bits to count.',
      returns: 'The count of 0 bits from bit 0 up to the first 1 bit. It is 32 for 0.',
    },
    firstLeadingBit: {
      param: 'The value whose most significant bit to find.',
      returns:
        'For an unsigned `value`: the index of its most significant 1 bit, or `0xffffffff` for 0. For a signed `value`: the index of the most significant bit that differs from the sign bit, or -1 for 0 and -1.',
    },
    firstTrailingBit: {
      param: 'The value whose least significant 1 bit to find.',
      returns:
        'The index of the least significant 1 bit of `value`. It is all ones for 0: `0xffffffff` for a `u32`, and -1 for an `i32`.',
    },
  },
  extract: {
    params: ['The value to extract bits from.', ...OFFSET_COUNT],
    returns:
      'The `count` bits of `e` that start at bit `offset`, moved to the low bits. For a signed `e` the top extracted bit is copied upward.',
  },

  insert: {
    params: [
      'The value that receives the bits.',
      'The value whose low `count` bits go into `e`.',
      ...OFFSET_COUNT,
    ],
    returns:
      '`e` with its `count` bits from bit `offset` replaced by the low `count` bits of `newbits`.',
  },

  ldexp: {
    value: 'The value to scale.',
    returns: '`x` times 2 raised to the power of `e`.',
    vectorExponent:
      'The exponent: the power of 2 to scale by. It is an integer vector of the size of `x`: `vec2i`, `vec3i` or `vec4i`.',
    scalarExponent: 'The exponent: the power of 2 to scale by. It is an `i32`.',
    genericExponent:
      'The exponent: the power of 2 to scale by. It is an `i32`, or an `i32` vector of the size of `x`.',
    valueType: 'The scalar type of `x`: `f32` or `f64`.',
    exponentType: 'The scalar type of `e`: `i32`.',
  },
};
