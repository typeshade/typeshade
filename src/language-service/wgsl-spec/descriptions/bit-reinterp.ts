import type { WgslSpecFunctions } from '../types.js';

export const WGSL_SPEC_BIT_REINTERP: WgslSpecFunctions = {
  bitcast: [
    { signature: 'fn bitcast<T>(e : T) -> T', parameterization: '`T` is concrete numeric scalar or concrete numeric vector', description: 'Identity transform.\nComponent-wise when `T` is a vector.\nThe result is `e`.' },
    { signature: 'fn bitcast<T>(e : S) -> T', parameterization: '`S` is i32, u32, or f32\n`T` is not `S` and is i32, u32, or f32', description: 'Reinterpretation of bits as `T`.\nThe result is the reintepretation of bits in `e` as a `T` value.' },
    { signature: 'fn bitcast<vecN<T>>(e : vecN<S>) -> vecN<T>', parameterization: '`S` is i32, u32, or f32\n`T` is not `S` and is i32, u32, or f32', description: 'Component-wise reinterpretation of bits as `T`.\nThe result is the reintepretation of bits in `e` as a `vecN<T>` value.' },
    { signature: 'fn bitcast<u32>(e : AbstractInt) -> u32', parameterization: '', description: 'The identity operation if `e` can be represented as u32, otherwise it produces a shader-creation error. That is, produces the same result as `u32(e)`.\n\nComponent-wise when `e` is a vector.' },
    { signature: 'fn bitcast<vecN<u32>>(e : vecN<AbstractInt>) -> vecN<u32>', parameterization: '', description: 'The identity operation if `e` can be represented as u32, otherwise it produces a shader-creation error. That is, produces the same result as `u32(e)`.\n\nComponent-wise when `e` is a vector.' },
    { signature: 'fn bitcast<T>(e : vec2<f16>) -> T', parameterization: '`T` is i32, u32, or f32', description: 'Component-wise reinterpretation of bits as `T`.\nThe result is the reintepretation of the 32 bits in `e` as a `T` value, following the internal layout rules.' },
    { signature: 'fn bitcast<vec2<T>>(e : vec4<f16>) -> vec2<T>', parameterization: '`T` is i32, u32, or f32', description: 'Component-wise reinterpretation of bits as `T`.\nThe result is the reintepretation of the 64 bits in `e` as a `T` value, following the internal layout rules.' },
    { signature: 'fn bitcast<vec2<f16>>(e : T) -> vec2<f16>', parameterization: '`T` is i32, u32, or f32', description: 'Component-wise reinterpretation of bits as f16.\nThe result is the reintepretation of the 32 bits in `e` as an f16 value, following the internal layout rules.' },
    { signature: 'fn bitcast<vec4<f16>>(e : vec2<T>) -> vec4<f16>', parameterization: '`T` is i32, u32, or f32', description: 'Component-wise reinterpretation of bits as `vec2<f16>`.\nThe result is the reintepretation of the 64 bits in `e` as an f16 value, following the internal layout rules.' },
  ],
};
