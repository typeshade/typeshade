import type { WgslSpecFunctions } from '../types.js';

export const WGSL_SPEC_UNPACK: WgslSpecFunctions = {
  unpack2x16float: [
    { signature: 'fn unpack2x16float(e: u32) -> vec2<f32>', parameterization: '', description: 'Decomposes a 32-bit value into two 16-bit chunks, and reinterpets each chunk as a floating point value.\nComponent `i` of the result is the f32 representation of `v`, where `v` is the interpretation of bits 16×`i` through 16×`i + 15` of `e` as an IEEE-754 binary16 value. See [§ floating-point-conversion](https://gpuweb.github.io/gpuweb/wgsl/#floating-point-conversion).' },
  ],
  unpack2x16snorm: [
    { signature: 'fn unpack2x16snorm(e: u32) -> vec2<f32>', parameterization: '', description: 'Decomposes a 32-bit value into two 16-bit chunks, then reinterprets each chunk as a signed normalized floating point value.\nComponent `i` of the result is max(v ÷ 32767, -1), where `v` is the interpretation of bits 16×`i` through 16×`i + 15` of `e` as a twos-complement signed integer.' },
  ],
  unpack2x16unorm: [
    { signature: 'fn unpack2x16unorm(e: u32) -> vec2<f32>', parameterization: '', description: 'Decomposes a 32-bit value into two 16-bit chunks, then reinterprets each chunk as an unsigned normalized floating point value.\nComponent `i` of the result is `v` ÷ 65535, where `v` is the interpretation of bits 16×`i` through 16×`i + 15` of `e` as an unsigned integer.' },
  ],
  unpack4x8snorm: [
    { signature: 'fn unpack4x8snorm(e: u32) -> vec4<f32>', parameterization: '', description: 'Decomposes a 32-bit value into four 8-bit chunks, then reinterprets each chunk as a signed normalized floating point value.\nComponent `i` of the result is max(v ÷ 127, -1), where `v` is the interpretation of bits 8×`i` through 8×`i + 7` of `e` as a twos-complement signed integer.' },
  ],
  unpack4x8unorm: [
    { signature: 'fn unpack4x8unorm(e: u32) -> vec4<f32>', parameterization: '', description: 'Decomposes a 32-bit value into four 8-bit chunks, then reinterprets each chunk as an unsigned normalized floating point value.\nComponent `i` of the result is `v` ÷ 255, where `v` is the interpretation of bits 8×`i` through 8×`i + 7` of `e` as an unsigned integer.' },
  ],
  unpack4xI8: [
    { signature: 'fn unpack4xI8(e: u32) -> vec4<i32>', parameterization: '', description: '`e` is interpreted as a vector with four 8-bit signed integer components. Unpack `e` into a vec4<i32> with sign extension.' },
  ],
  unpack4xU8: [
    { signature: 'fn unpack4xU8(e: u32) -> vec4<u32>', parameterization: '', description: '`e` is interpreted as a vector with four 8-bit unsigned integer components. Unpack `e` into a vec4<u32> with zero extension.' },
  ],
};
