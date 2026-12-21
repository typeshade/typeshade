import type { WgslSpecFunctions } from '../types.js';

export const WGSL_SPEC_PACK: WgslSpecFunctions = {
  pack2x16float: [
    { signature: 'fn pack2x16float(e: vec2<f32>) -> u32', parameterization: '', description: 'Converts two floating point values to half-precision floating point numbers, and then combines them into one `u32` value.\nComponent `e[i]` of the input is converted to a IEEE-754 binary16 value, which is then placed in bits 16 × `i` through 16 × `i` + 15 of the result. See [§ floating-point-conversion](https://gpuweb.github.io/gpuweb/wgsl/#floating-point-conversion).\n\nIf either `e[0]` or `e[1]` is outside the finite range of binary16 then:\n* It is a shader-creation error if `e` is a const-expression.\n* It is a pipeline-creation error if `e` is an override-expression.\n* Otherwise the result is an indeterminate value for u32.' },
  ],
  pack2x16snorm: [
    { signature: 'fn pack2x16snorm(e: vec2<f32>) -> u32', parameterization: '', description: 'Converts two normalized floating point values to 16-bit signed integers, and then combines them into one `u32` value.\nComponent `e[i]` of the input is converted to a 16-bit twos complement integer value ⌊ 0.5 + 32767 × min(1, max(-1, e[i])) ⌋ which is then placed in bits 16 × `i` through 16 × `i` + 15 of the result.' },
  ],
  pack2x16unorm: [
    { signature: 'fn pack2x16unorm(e: vec2<f32>) -> u32', parameterization: '', description: 'Converts two normalized floating point values to 16-bit unsigned integers, and then combines them into one `u32` value.\nComponent `e[i]` of the input is converted to a 16-bit unsigned integer value ⌊ 0.5 + 65535 × min(1, max(0, e[i])) ⌋ which is then placed in bits 16 × `i` through 16 × `i` + 15 of the result.' },
  ],
  pack4x8snorm: [
    { signature: 'fn pack4x8snorm(e: vec4<f32>) -> u32', parameterization: '', description: 'Converts four normalized floating point values to 8-bit signed integers, and then combines them into one `u32` value.\n\nComponent `e[i]` of the input is converted to an 8-bit twos complement integer value ⌊ 0.5 + 127 × min(1, max(-1, e[i])) ⌋ which is then placed in bits 8 × `i` through 8 × `i` + 7 of the result.' },
  ],
  pack4x8unorm: [
    { signature: 'fn pack4x8unorm(e: vec4<f32>) -> u32', parameterization: '', description: 'Converts four normalized floating point values to 8-bit unsigned integers, and then combines them into one `u32` value.\n\nComponent `e[i]` of the input is converted to an 8-bit unsigned integer value ⌊ 0.5 + 255 × min(1, max(0, e[i])) ⌋ which is then placed in bits 8 × `i` through 8 × `i` + 7 of the result.' },
  ],
  pack4xI8: [
    { signature: 'fn pack4xI8(e: vec4<i32>) -> u32', parameterization: '', description: 'Pack the lower 8 bits of each component of `e` into a u32 value and drop all the unused bits.\n\nComponent `e[i]` of the input is mapped to bits 8 × `i` through 8 × `i` + 7 of the result.' },
  ],
  pack4xI8Clamp: [
    { signature: 'fn pack4xI8Clamp(e: vec4<i32>) -> u32', parameterization: '', description: 'Clamp each component of `e` in the range [-128, 127] and then pack the lower 8 bits of each component into a u32 value.\n\nComponent `e[i]` of the input is mapped to bits 8 × `i` through 8 × `i` + 7 of the result.' },
  ],
  pack4xU8: [
    { signature: 'fn pack4xU8(e: vec4<u32>) -> u32', parameterization: '', description: 'Pack the lower 8 bits of each component of `e` into a u32 value and drop all the unused bits.\n\nComponent `e[i]` of the input is mapped to bits 8 × `i` through 8 × `i` + 7 of the result.' },
  ],
  pack4xU8Clamp: [
    { signature: 'fn pack4xU8Clamp(e: vec4<u32>) -> u32', parameterization: '', description: 'Clamp each component of `e` in the range of [0, 255] and then pack the lower 8 bits of each component into a u32 value.\n\nComponent `e[i]` of the input is mapped to bits 8 × `i` through 8 × `i` + 7 of the result.' },
  ],
};
