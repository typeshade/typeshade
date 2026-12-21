import type { FormTexts } from '../types.js';

const QUANTIZED =
  '`e` as an IEEE-754 binary16 holds it, widened back to an `f32`. If `e` is outside the finite range of binary16, the result is indeterminate. In WGSL, a constant `e` there is a shader-creation error.';
const VECTOR_QUANTIZED = `${QUANTIZED} Its type is that of \`e\`. The call works on each component.`;

const BASE: FormTexts = {
  'array(V)': {
    typeParams: {
      V: 'The tuple of the types of `values`. The element type and the element count of the array come from it.',
    },
    params: ['The elements of the array: one argument for each element. They share one type.'],
    returns:
      'An `array<T, N>` that holds `values`. `T` is the type that the values share, and `N` is their count.',
  },
  'array(readonly T[])': {
    typeParams: {
      T: 'The element type of the array.',
      N: 'The element count of the array.',
    },
    params: [
      'The elements of the array, `N` in all, each of type `T`. With none, every element is the zero of `T`.',
    ],
    returns: 'An `array<T, N>` that holds `values`.',
  },
  'fn quantizeToF16(f32) -> f32': {
    params: ['The `f32` to quantize.'],
    returns: QUANTIZED,
  },
  'fn quantizeToF16<N: num>(vec<N, f32>) -> vec<N, f32>': {
    typeParams: { V: 'The vector type of `e`: `vec2`, `vec3` or `vec4`.' },
    params: ['The vector to quantize. Its type is `vec2`, `vec3` or `vec4`.'],
    returns: VECTOR_QUANTIZED,
  },
  'quantizeToF16(T)': {
    typeParams: { T: 'The vector type of `e`: `vec2`, `vec3` or `vec4`.' },
    params: ['The vector to quantize. Its type is `vec2`, `vec3` or `vec4`.'],
    returns: VECTOR_QUANTIZED,
  },
  'workgroupUniformLoad(T)': {
    typeParams: { T: 'The type of the value that `w` holds. A `workgroup` variable can hold it.' },
    params: ['The `workgroup` variable to read.'],
    returns: 'The value of `w`. Every invocation of the workgroup gets the same value.',
  },
  'fn dot4U8Packed(u32, u32) -> u32': {
    params: [
      'The first operand: four unsigned 8-bit integers packed into one `u32`.',
      'The second operand: four unsigned 8-bit integers packed into one `u32`.',
    ],
    returns: 'The sum of the four products of the byte pairs of `a` and `b`, as a `u32`.',
  },
  'fn dot4I8Packed(u32, u32) -> i32': {
    params: [
      'The first operand: four signed 8-bit integers packed into one `u32`.',
      'The second operand: four signed 8-bit integers packed into one `u32`.',
    ],
    returns:
      'The sum of the four products of the byte pairs of `a` and `b`, as an `i32`. Each byte is sign-extended first.',
  },
  'bitcast(BitcastArg<T>)': {
    typeParams: {
      T: 'The target type: `u32`, `f32`, `vec2u`, `vec3u`, `vec4u`, `vec2`, `vec3` or `vec4`.',
    },
    params: [
      'The value whose bits to read as `T`. It is the other of `f32` and `u32`, or the vector of the same size with the other component type.',
    ],
    returns:
      'The 32 bits of `e` read as a `T`, with no conversion. Each component of a vector is read alone.',
  },
};

export const OTHER_FORM_TEXTS: FormTexts = {
  ...BASE,
  'quantizeToF16(f32)': BASE['fn quantizeToF16(f32) -> f32']!,
  'dot4U8Packed(u32, u32)': BASE['fn dot4U8Packed(u32, u32) -> u32']!,
  'dot4I8Packed(u32, u32)': BASE['fn dot4I8Packed(u32, u32) -> i32']!,
};
