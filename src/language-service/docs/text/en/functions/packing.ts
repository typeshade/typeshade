import type { DocTexts } from '../../types.js';

export const PACKING_TEXTS: DocTexts = {
  quantizeToF16:
    'Rounds `e` to what an IEEE-754 binary16 can hold and returns it as an `f32`, so a shader can see the precision an f16 pipeline would give it without the `shader-f16` extension. Takes an `f32` or a float vector. GLSL ES 3.00 has no such builtin, so it is spelled as a `packHalf2x16`/`unpackHalf2x16` round trip, whose rounding of an exact half that spec does not pin.',
  pack4x8unorm:
    'Packs the `vec4` `e` of values in [0, 1] into the four bytes of a `u32`, component 0 in the low byte. Hand-inlined on GLSL ES 3.00, which has no `packUnorm4x8` (that is ES 3.10).',
  dot4U8Packed:
    'Reads `a` and `b`, both `u32`, as four UNSIGNED bytes and sums the four products into a `u32`. Not supported yet on the WebGL2 tier: TypeShade emits no GLSL ES 3.00 form of it, so a module using it emits WGSL alone. The host should check `navigator.gpu.wgslLanguageFeatures` for `packed_4x8_integer_dot_product`, which `reflect().requiredLanguageFeatures` reports.',
  dot4I8Packed:
    'Reads `a` and `b`, both `u32`, as four SIGNED bytes and sums the four products into an `i32`, wrapping at 32 bits. Not supported yet on the WebGL2 tier, like `dot4U8Packed`.',
  pack4xU8:
    'Packs the low byte of each component of the `vec4u` `e` into a `u32`, component 0 in the low byte. A component that does not fit is TRUNCATED, not clamped; `pack4xU8Clamp` saturates instead. Not supported yet on the WebGL2 tier.',
  pack4xI8:
    'Packs the low byte of each component of the `vec4i` `e` into a `u32`, four bytes in a word. The result is unsigned even though the components are not; a component that does not fit is TRUNCATED, where `pack4xI8Clamp` saturates. Not supported yet on the WebGL2 tier.',
  pack4xU8Clamp:
    'Packs the `vec4u` `e` into a `u32` as four bytes, clamping each component into [0, 255] first. Not supported yet on the WebGL2 tier.',
  pack4xI8Clamp:
    'Packs the `vec4i` `e` into a `u32` as four bytes, clamping each component into [-128, 127] first. The result is unsigned because it is a word of bytes, not a number with a sign. Not supported yet on the WebGL2 tier.',
  unpack4xU8:
    'Unpacks the four bytes of the `u32` `e` into a `vec4u`, the low byte into component 0. The inverse of `pack4xU8`. Not supported yet on the WebGL2 tier.',
  unpack4xI8:
    'Unpacks the four bytes of the `u32` `e` into a `vec4i`, sign-extending each byte, the low byte into component 0. The inverse of `pack4xI8`. Not supported yet on the WebGL2 tier.',
  pack4x8snorm:
    'Packs the `vec4` `e` of values in [-1, 1] into the four bytes of a `u32` as signed bytes, component 0 in the low byte. Hand-inlined on GLSL ES 3.00, which has no `packSnorm4x8` (that is ES 3.10).',
  unpack4x8unorm:
    'Unpacks the four bytes of the `u32` `e` into a `vec4` of values in [0, 1], the low byte into component 0. The inverse of `pack4x8unorm`.',
  unpack4x8snorm:
    'Unpacks the four bytes of the `u32` `e` into a `vec4` of values in [-1, 1], reading each as a signed byte, the low byte into component 0. The inverse of `pack4x8snorm`.',
  pack2x16float:
    'Packs the `vec2` `e` into two IEEE-754 binary16 halves of a `u32`, component 0 in the low 16 bits. `packHalf2x16` on GLSL ES 3.00.',
  pack2x16unorm:
    'Packs the `vec2` `e` of values in [0, 1] into two 16-bit halves of a `u32`, component 0 in the low 16 bits. `packUnorm2x16` on GLSL ES 3.00.',
  pack2x16snorm:
    'Packs the `vec2` `e` of values in [-1, 1] into two signed 16-bit halves of a `u32`, component 0 in the low 16 bits. `packSnorm2x16` on GLSL ES 3.00.',
  unpack2x16float:
    'Unpacks the two binary16 halves of the `u32` `e` into a `vec2`, the low 16 bits into component 0. `unpackHalf2x16` on GLSL ES 3.00.',
  unpack2x16unorm:
    'Unpacks the two 16-bit halves of the `u32` `e` into a `vec2` of values in [0, 1], the low 16 bits into component 0. `unpackUnorm2x16` on GLSL ES 3.00.',
  unpack2x16snorm:
    'Unpacks the two signed 16-bit halves of the `u32` `e` into a `vec2` of values in [-1, 1], the low 16 bits into component 0. `unpackSnorm2x16` on GLSL ES 3.00.',
};
