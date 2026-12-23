/** One Markdown sentence per builtin function: free math functions, expansions, casts, vector
 * constructors, array, fill, uniform, storage, and random. Shared by `hover.ts` and `completions.ts`. */
export const FUNCTION_DOCS: Readonly<Record<string, string>> = {
  subgroupAdd:
    "Returns the sum of `value` over the lanes of the subgroup, in every active lane. A float sum's order is the device's. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupMul:
    "Returns the product of `value` over the lanes of the subgroup, in every active lane. A float product's order is the device's. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupMin:
    "Returns the least `value` over the lanes of the subgroup, in every active lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupMax:
    "Returns the greatest `value` over the lanes of the subgroup, in every active lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupAnd:
    "Returns the bitwise AND of `value` over the lanes of the subgroup, in every active lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupOr:
    "Returns the bitwise OR of `value` over the lanes of the subgroup, in every active lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupXor:
    "Returns the bitwise XOR of `value` over the lanes of the subgroup, in every active lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupExclusiveAdd:
    "Returns the sum of `value` over the lanes before this one in the subgroup, 0 in the first lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupInclusiveAdd:
    "Returns the sum of `value` over the lanes up to and including this one in the subgroup. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupExclusiveMul:
    "Returns the product of `value` over the lanes before this one in the subgroup, 1 in the first lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupInclusiveMul:
    "Returns the product of `value` over the lanes up to and including this one in the subgroup. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupAll:
    "Returns true when `e` is true in every lane of the subgroup. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupAny:
    "Returns true when `e` is true in any lane of the subgroup. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupBallot:
    "Returns a `vec4u` bitmask with one bit per lane of the subgroup, set where `pred` is true. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupElect:
    "Returns true in the lowest active lane of the subgroup and false in every other. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupBroadcast:
    "Returns `value` from the lane `sourceLaneIndex` of the subgroup, in every active lane; `sourceLaneIndex` must be an integer literal written in the call. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupBroadcastFirst:
    "Returns `value` from the lowest active lane of the subgroup, in every active lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupShuffle:
    "Returns `value` from the lane `sourceLaneIndex` of the subgroup. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupShuffleDown:
    "Returns `value` from the lane `delta` above this one in the subgroup. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupShuffleUp:
    "Returns `value` from the lane `delta` below this one in the subgroup. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupShuffleXor:
    "Returns `value` from the lane whose index is this lane's index XOR `mask`. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  exp2: 'Returns `2` raised to the power of `x`, componentwise over vectors.',
  saturate:
    'Clamps `x` to the range [0, 1], componentwise over vectors. GLSL ES 3.00 has no `saturate`, so it compiles to `clamp(x, 0.0, 1.0)` there.',
  fwidth:
    'Returns the sum of the absolute screen-space derivatives of `x` in both directions, `abs(dpdx(x)) + abs(dpdy(x))`, componentwise over vectors. Fragment stage only; the CPU oracle returns zero.',
  reflect:
    'Reflects the incident vector `i` about the normal `n`: `i - 2 * dot(n, i) * n`. `n` should be normalized. Same shape in, same shape out.',
  refract:
    'Refracts the incident vector `i` through a surface with normal `n` and ratio of indices `eta`; returns the zero vector on total internal reflection. Both vectors should be normalized.',
  faceForward:
    'Returns `n` if `dot(nref, i)` is negative, else `-n`: the normal that faces the incident vector. `faceforward` on GLSL.',
  transpose: 'Returns the transpose of the matrix `m`.',
  determinant: 'Returns the determinant of the matrix `m` as an `f32`.',
  ldexp:
    'Returns `x * 2^e`: an `f32` or float vector `x` with an `i32` or integer vector exponent `e` of the same shape. A bare literal exponent is an `i32`. Spelled through `intBitsToFloat` on GLSL ES 3.00, which has no `ldexp`.',
  quantizeToF16:
    'Rounds `e` to what an IEEE-754 binary16 can hold and returns it as an `f32`, so a shader can see the precision an f16 pipeline would give it without the `shader-f16` extension. Takes an `f32` or a float vector. GLSL ES 3.00 has no such builtin, so it is spelled as a `packHalf2x16`/`unpackHalf2x16` round trip, whose rounding of an exact half that spec does not pin.',
  pack4x8unorm:
    'Packs the `vec4` `e` of values in [0, 1] into the four bytes of a `u32`, component 0 in the low byte. Hand-inlined on GLSL ES 3.00, which has no `packUnorm4x8` (that is ES 3.10).',
  atomicCompareExchangeWeak:
    'Stores `value` into `location` only when `location` holds `compare`, as one indivisible step, but the store can fail even then. Answers a struct: `old_value` is what `location` held before the call and `exchanged` says whether the store happened, so read `exchanged`. WGSL gives that struct no writable name, so bind the result with `const` and read its fields.',
  textureBarrier:
    'Holds every invocation of the workgroup until all have arrived, ordering their writes to the TEXTURE address space. A statement, in a compute entry or a function it calls, in uniform control flow; not supported yet on the WebGL2 tier, where an entry that reaches a texture does not run as the pass program (Rule 8.24). Part of the `readonly_and_readwrite_storage_textures` WGSL language feature that `reflect().requiredLanguageFeatures` reports.',
  workgroupUniformLoad:
    "Reads one value out of workgroup memory with a barrier on each side, so every invocation of the workgroup gets the same one. Takes the place `w` in `workgroup<T>` memory, not storage, and returns its type. It cuts a phase on WebGL2 as a barrier does (Rule 8.24), and it carries a barrier's placement rules: a compute entry or a function it calls, in uniform control flow.",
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
  dpdxCoarse:
    'The partial derivative of `x` with respect to the window x coordinate, computed at the coarser granularity. Fragment stage only; `dFdx` on GLSL, which picks its own granularity; the CPU oracle returns zero.',
  dpdxFine:
    'The partial derivative of `x` with respect to the window x coordinate, computed at the finer granularity. Fragment stage only; `dFdx` on GLSL, which picks its own granularity; the CPU oracle returns zero.',
  dpdyCoarse:
    'The partial derivative of `x` with respect to the window y coordinate, computed at the coarser granularity. Fragment stage only; `dFdy` on GLSL; the CPU oracle returns zero.',
  dpdyFine:
    'The partial derivative of `x` with respect to the window y coordinate, computed at the finer granularity. Fragment stage only; `dFdy` on GLSL; the CPU oracle returns zero.',
  fwidthCoarse:
    '`abs(dpdxCoarse(x)) + abs(dpdyCoarse(x))`. Fragment stage only; `fwidth` on GLSL; the CPU oracle returns zero.',
  fwidthFine:
    '`abs(dpdxFine(x)) + abs(dpdyFine(x))`. Fragment stage only; `fwidth` on GLSL; the CPU oracle returns zero.',
  dpdx: 'Returns the partial derivative of `x` with respect to the window x coordinate, componentwise over vectors. Fragment stage only (`dFdx` on GLSL); the CPU oracle returns zero.',
  dpdy: 'Returns the partial derivative of `x` with respect to the window y coordinate, componentwise over vectors. Fragment stage only (`dFdy` on GLSL); the CPU oracle returns zero.',
  fma: 'Returns `a * b + c`, componentwise over vectors. GLSL ES 3.00 has no `fma`, so the product and sum are inlined there.',
  any: 'Whether any component of the vector of bools `v` is true: `any(a < b)`. A scalar bool passes through. Over an array, write `xs.some((x) => ...)`.',
  all: 'Whether every component of the vector of bools `v` is true: `all(a === b)`. A scalar bool passes through. Over an array, write `xs.every((x) => ...)`.',
  zip: 'A fixed-size array built from the arrays `xs` and `ys` of one length, element by element: `zip(xs, ys, (a, b) => a * b)`. Unrolled into one call of `f` per element; the function may read the variables around it.',
  select:
    "Returns `trueValue` where `cond` is true and `falseValue` where it is false, in WGSL's argument order: the condition comes last. A call: `falseValue`, `trueValue` and `cond` are all evaluated, in that order. Write `cond ? trueValue : falseValue` to evaluate one arm.",
  structuredClone:
    'A deep copy of `value`, as in JavaScript: `const b = structuredClone(a)` gives a struct or an array whose fields and elements are its own, so a write to `b` does not change `a`. An instance of a class is not copied this way yet; build one with `new`.',
  bool: 'Converts the numeric scalar `value` to `bool`: true where `value` is not zero, spelled as the compare `value != 0`. A `bool` argument is returned as it is.',
  f64: 'Widens the `f32` `value` to the emulated double `f64`. A value that is already `f64` is returned as it is; cast an integer to `f32` first.',
  textureSample:
    'Samples a float texture through the sampler `sampler` with the implicit level of detail, in the fragment stage only: at `coords` on a `texture_2d`, by a `vec3` direction on a `texture_cube`, by a `vec3` coordinate on a `texture_3d`, by one `f32` on a `texture_1d`, and on an array texture the argument `array_index` after `coords` picks the layer. Compiles to `textureSample` on WGSL and `texture` on GLSL, where the layer is folded into a `vec3` coordinate; the GLSL lowering of a `texture_1d` or a `texture_cube_array` is not supported yet (Rule 10.5), so a module using one emits WGSL alone and is not supported yet on the WebGL2 tier.',
  textureGather:
    'Reads one channel from the four texels a linear filter would blend at the coordinate on mip level 0, through the sampler `sampler`, and returns them as a `vec4` in the order (umin,vmax), (umax,vmax), (umax,vmin), (umin,vmin), in any stage. On a colour texture the first argument `component` is the channel, a whole number from 0 to 3 written in the call; a depth texture has one channel and takes none; an array texture takes the layer `array_index` after `coords`. Compiles to `textureGather` on WGSL; its GLSL lowering is not supported yet (Rule 10.5), so a module using it emits WGSL alone.',
  textureGatherCompare:
    'Compares the reference depth `depth_ref` against the four texels a linear filter would blend at the coordinate on mip level 0, through the comparison sampler `sampler`, and returns the four results (0 or 1 each) as a `vec4` in the order (umin,vmax), (umax,vmax), (umax,vmin), (umin,vmin), in any stage. On a `texture_depth_2d_array` or a `texture_depth_cube_array` the layer `array_index` comes before the reference. Compiles to `textureGatherCompare` on WGSL; its GLSL lowering is not supported yet (Rule 10.5), so a module using it emits WGSL alone.',
  textureSampleLevel:
    'Samples a float texture through the sampler `sampler` at an explicit mip `level`, in any stage; the coordinate is a `vec2` on a `texture_2d` and a `vec3` on a `texture_cube` or a `texture_3d`. On a `texture_2d_array` the layer `array_index` comes before the level. Compiles to `textureSampleLevel` on WGSL and `textureLod` on GLSL.',
  textureSampleBias:
    'Samples a float texture through the sampler `sampler` with the implicit level of detail shifted by `bias`, in the fragment stage only; the coordinate is a `vec2` on a `texture_2d` and a `vec3` on a `texture_cube` or a `texture_3d`. On a `texture_2d_array` the layer `array_index` comes before the bias. Compiles to `textureSampleBias` on WGSL and to `texture` with a bias argument on GLSL.',
  textureSampleGrad:
    'Samples a float texture through the sampler `sampler` with the explicit gradients `ddx` and `ddy`, which have the width of the coordinate, in any stage. On a `texture_2d_array` the layer `array_index` comes before the gradients. Compiles to `textureSampleGrad` on WGSL and `textureGrad` on GLSL.',
  textureLoad:
    'Reads one texel of `texture` at the integer `coords` and mip `level` without filtering, by a `vec2i` on a `texture_2d`, a `vec3i` on a `texture_3d` and one integer on a `texture_1d`; a cube texture has no texel fetch on either target. On a `texture_2d_array` the layer `array_index` comes before the level, and on a `texture_multisampled_2d` or `texture_depth_multisampled_2d` the third argument `sample_index` is the sample index instead of a `level`. Compiles to `textureLoad` on WGSL and `texelFetch` on GLSL, where the lowering of a multisampled texture is not supported yet (Rule 10.5), so a module loading one emits WGSL alone.',
  textureNumSamples:
    'Returns the number of samples per texel of `texture`, a `texture_multisampled_2d` or a `texture_depth_multisampled_2d` as a `u32`. A single-sample texture is refused. Compiles to `textureNumSamples` on WGSL; its GLSL lowering is not supported yet (Rule 10.5), so a module using it emits WGSL alone.',
  textureSampleCompare:
    'Compares the reference depth `depth_ref` against the shadow map at `coords` through the comparison sampler `sampler`, with the implicit level of detail, in the fragment stage only; returns an `f32`, how much of the filter footprint passed. On a `texture_depth_2d_array` the layer `array_index` comes before the reference, and on a `texture_depth_cube` the coordinate is a `vec3` direction. Compiles to `textureSampleCompare` on WGSL and `texture(sampler2DShadow, vec3(uv, ref))` on GLSL, where the reference folds into the coordinate.',
  textureSampleCompareLevel:
    'Compares the reference depth `depth_ref` against the shadow map at `coords` through the comparison sampler `sampler` at mip level 0, in any stage; returns an `f32`, how much of the filter footprint passed. On a `texture_depth_2d_array` the layer `array_index` comes before the reference, and on a `texture_depth_cube` the coordinate is a `vec3` direction. Compiles to `textureSampleCompareLevel` on WGSL and to `textureLod` at level zero on a `sampler2DShadow` on GLSL, where the reference folds into the coordinate.',
  textureStore:
    'Writes one texel to the storage `texture` at the integer `coords`, on a binding declared `"write"` or `"read_write"`; returns nothing. The `value` is the texel the format decides: a `"…uint"` format stores a `vec4u`, a `"…sint"` one a `vec4i`, and every other one a `vec4`. Compiles to `textureStore` on WGSL; in a render entry its GLSL lowering is not supported yet (Rule 10.5), so a module using it emits WGSL alone, and on the CPU tier a store into a `CpuTexture` converts the value as the format decides while a store outside it, or into a texture not in that memory, is dropped (Rule 11.7).',
  textureDimensions:
    'Returns the size of the base mip level of `texture`: width and height as a `vec2u`, width, height and depth as a `vec3u` on a `texture_3d`, or the width alone as a `u32` on a `texture_1d`. On a cube texture it is the size of one face.',
  textureNumLayers:
    'Returns the number of layers of `texture`, a `texture_2d_array` or a `texture_cube_array` as a `u32`. A texture with no layers is refused.',
  atomicLoad:
    'Reads the value of `location`, an `atomic<u32>` or `atomic<i32>` in a workgroup variable or a read-write storage binding (`atomicLoad(bins[i])`). Compiles to `atomicLoad(&bins[i])` on WGSL; its GLSL lowering is not supported yet (Rule 10.5), so a module using it emits WGSL alone. The CPU oracle runs invocations in order and reads the location.',
  atomicStore:
    'Writes `value` to `location`, an atomic in a workgroup variable or a read-write storage binding (`atomicStore(bins[i], 0)`); returns nothing. Compiles to `atomicStore(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicStoreMax:
    'Stores the larger of the `atomic<vec2u>` `location` and `value` (`atomicStoreMax(vis[i], vec2u(low, high))`), comparing `(y << 32) | x` as an unsigned 64-bit number; returns nothing. The result does not depend on the order of the invocations. Compiles to `atomicStoreMax(&vis[i], v)` under `enable atomic_vec2u_min_max;`, which the type turns on; it runs on WebGPU where the device has the `atomic-vec2u-min-max` feature and on the CPU tier; a device without the feature, and WebGL2, are not supported yet (change 0194).',
  atomicStoreMin:
    'Stores the smaller of the `atomic<vec2u>` `location` and `value` (`atomicStoreMin(vis[i], vec2u(low, high))`), comparing `(y << 32) | x` as an unsigned 64-bit number; returns nothing. The result does not depend on the order of the invocations. Compiles to `atomicStoreMin(&vis[i], v)` under `enable atomic_vec2u_min_max;`, which the type turns on; it runs on WebGPU where the device has the `atomic-vec2u-min-max` feature and on the CPU tier; a device without the feature, and WebGL2, are not supported yet (change 0194).',
  atomicAdd:
    'Adds `value` to `location` as one indivisible step and returns the value it held before (`atomicAdd(bins[i], 1)`). Wraps at 32 bits. Compiles to `atomicAdd(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicSub:
    'Subtracts `value` from `location` as one indivisible step and returns the value `location` held before. Wraps at 32 bits. Compiles to `atomicSub(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicMin:
    'Stores the smaller of `location` and `value` as one indivisible step and returns the value `location` held before. Compiles to `atomicMin(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicMax:
    'Stores the larger of `location` and `value` as one indivisible step and returns the value `location` held before. Compiles to `atomicMax(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicAnd:
    'Stores the bitwise AND of `location` and `value` as one indivisible step and returns the value `location` held before. Compiles to `atomicAnd(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicOr:
    'Stores the bitwise OR of `location` and `value` as one indivisible step and returns the value `location` held before. Compiles to `atomicOr(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicXor:
    'Stores the bitwise XOR of `location` and `value` as one indivisible step and returns the value `location` held before. Compiles to `atomicXor(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicExchange:
    'Stores `value` in `location` as one indivisible step and returns the value `location` held before. Compiles to `atomicExchange(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  workgroupBarrier:
    'Waits until every invocation of the workgroup has reached this line, and makes every write to workgroup memory before it visible to every invocation after it. A statement, in a compute entry or a helper and never inside an `if` or `switch`. On WebGL2 it cuts a phase of the pass program, when the entry reaches no texture (Rule 8.24); the CPU oracle runs the workgroup in lockstep through `dispatch`.',
  storageBarrier:
    'Waits until every invocation of the workgroup has reached this line, and makes every write to storage before it visible to every invocation after it. A statement, in a compute entry or a helper and never inside an `if` or `switch`. On WebGL2 it cuts a phase of the pass program, when the entry reaches no texture (Rule 8.24); the CPU oracle runs the workgroup in lockstep through `dispatch`.',
  sin: 'Returns the sine of `x` (in radians), componentwise over vectors. Also accepts `f64` operands.',
  cos: 'Returns the cosine of `x` (in radians), componentwise over vectors. Also accepts `f64` operands.',
  tan: 'Returns the tangent of `x` (in radians), componentwise over vectors. Accepts `f32` and integer scalar/vector operands only.',
  asin: 'Returns the arcsine of `x` (in radians), componentwise over vectors. The domain is `[-1, 1]`. Outside it the GPU result is undefined, and the CPU oracle returns NaN.',
  acos: 'Returns the arccosine of `x` (in radians), componentwise over vectors. The domain is `[-1, 1]`. Outside it the GPU result is undefined, and the CPU oracle returns NaN.',
  atan: 'Returns the arctangent of `x` (in radians), componentwise over vectors.',
  atan2:
    'Returns the arctangent of `y/x` (in radians), using the signs of both arguments to determine the quadrant, taking arguments in the order `(y, x)`. Compiles to `atan2(y, x)` on WGSL and `atan(y, x)` on GLSL.',
  sinh: 'Returns the hyperbolic sine of `x`, componentwise over vectors.',
  cosh: 'Returns the hyperbolic cosine of `x`, componentwise over vectors.',
  tanh: 'Returns the hyperbolic tangent of `x`, componentwise over vectors.',
  asinh: 'Returns the inverse hyperbolic sine of `x`, componentwise over vectors.',
  acosh:
    'Returns the inverse hyperbolic cosine of `x`, componentwise over vectors. The domain is `[1, ∞)`. Below 1 the GPU result is undefined, and the CPU oracle returns NaN.',
  atanh:
    'Returns the inverse hyperbolic tangent of `x`, componentwise over vectors. When the magnitude of `x` is 1 or more, the GPU result is undefined. The CPU oracle returns `±Infinity` at `±1` and NaN beyond.',
  exp: 'Returns the exponential function (e raised to the power of `x`), componentwise over vectors.',
  log: 'Returns the natural logarithm of `x`, componentwise over vectors.',
  log2: 'Returns the base-2 logarithm of `x`, componentwise over vectors.',
  sqrt: 'Returns the square root of `x`, componentwise over vectors. Also accepts `f64` operands.',
  inverseSqrt:
    'Returns the reciprocal of the square root of `x` (1/sqrt(x)), componentwise over vectors. WGSL spells this `inverseSqrt`, GLSL spells it `inversesqrt`.',
  abs: 'Returns the absolute value of `x`, componentwise over vectors. Also accepts `f64` operands.',
  sign: 'Returns -1 if `x` is negative, 1 if positive, and 0 if zero, componentwise over vectors.',
  floor:
    'Returns the largest integer not greater than `x`, componentwise over vectors. Also accepts `f64` operands.',
  ceil: 'Returns the smallest integer not less than `x`, componentwise over vectors.',
  round:
    'Rounds `x` to the nearest integer, with halfway cases rounding to the nearest even integer, componentwise over vectors.',
  trunc: 'Returns `x` truncated toward zero, componentwise over vectors.',
  fract:
    'Returns the fractional part of `x` as `x` minus `floor(x)`, in the range [0, 1], componentwise over vectors. Also accepts `f64` operands.',
  mod: 'Returns the floor-modulo remainder of `a` divided by `b`, with the sign of `b`, componentwise over vectors. `mod(-7, 3)` returns 2, not -1 like the `%` operator, which uses truncating modulo.',
  min: 'Returns the lesser of `a` and `b`, componentwise over vectors. With a NaN argument the GPU result is undefined, and the CPU oracle returns the other argument. Also accepts `f64` operands.',
  max: 'Returns the greater of `a` and `b`, componentwise over vectors. With a NaN argument the GPU result is undefined, and the CPU oracle returns the other argument. Also accepts `f64` operands.',
  clamp:
    'Clamps `x` to the range [low, high], computed as `min(max(x, low), high)`, componentwise over vectors.',
  mix: 'Returns `a * (1 - t) + b * t`. `t` is a scalar or the same shape as `a` and `b`. `f64` vectors accept an `f32` blend factor.',
  step: 'Returns 0 when `x` is less than `edge`, and 1 otherwise. `edge` comes first, followed by `x`. Componentwise over vectors.',
  smoothstep:
    'Applies Hermite interpolation between `edge0` and `edge1`, clamped to `[0, 1]`. Returns 0 when `x` is less than or equal to `edge0`, 1 when greater than or equal to `edge1`, and interpolates smoothly between. Componentwise over vectors.',
  length:
    'Returns the length (magnitude) of the vector `v`, computed as the square root of the sum of squared components.',
  distance: 'Returns the Euclidean distance between `a` and `b`, computed as `length(a - b)`.',
  dot: 'Returns the dot product of the vectors `a` and `b`: the sum of products of corresponding components. Reduces a vector to a scalar.',
  cross:
    'Computes the cross product of the `vec3` values `a` and `b`, returning a `vec3`. Undefined for other vector shapes.',
  normalize:
    "Returns a unit vector in the same direction as `v`, computed by dividing each component by the vector's length. For the zero vector the GPU result is undefined, and the CPU oracle returns NaN in each component. Also accepts `f64` operands.",
  degrees: 'Converts `x` from radians to degrees, multiplying by 180/π.',
  radians: 'Converts `x` from degrees to radians, multiplying by π/180.',
  f32: 'Casts `value` to `f32` single-precision floating-point by inlining a literal value rounded to 32-bit precision. This is equivalent to `Math.fround(value)`.',
  i32: "Casts `value` to `i32` signed 32-bit integer by truncating toward zero. Literal values outside [-2^31, 2^31-1] are a compile error; at runtime, out-of-range values wrap via two's-complement.",
  u32: "Casts `value` to `u32` unsigned 32-bit integer by truncating toward zero. Literal values outside [0, 2^32-1] are a compile error; at runtime, out-of-range values wrap via two's-complement.",
  mat2x2:
    'Builds a `mat2x2`, 2 columns of 2 components in column-major order, from 2 `vec2` columns (`column0` and `column1`), from 4 components column by column (`c0r0` to `c1r1`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is square, so `determinant` applies and `transpose` maps it to itself.',
  mat2: 'Builds a `mat2x2`, 2 columns of 2 components in column-major order, from 2 `vec2` columns (`column0` and `column1`), from 4 components column by column (`c0r0` to `c1r1`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is square, so `determinant` applies and `transpose` maps it to itself.',
  mat2x3:
    'Builds a `mat2x3`, 2 columns of 3 components in column-major order, from 2 `vec3` columns (`column0` and `column1`), from 6 components column by column (`c0r0` to `c1r2`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is not square, so it has no `determinant` and `transpose` gives a `mat3x2`.',
  mat2x4:
    'Builds a `mat2x4`, 2 columns of 4 components in column-major order, from 2 `vec4` columns (`column0` and `column1`), from 8 components column by column (`c0r0` to `c1r3`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is not square, so it has no `determinant` and `transpose` gives a `mat4x2`.',
  mat3x2:
    'Builds a `mat3x2`, 3 columns of 2 components in column-major order, from 3 `vec2` columns (`column0` to `column2`), from 6 components column by column (`c0r0` to `c2r1`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is not square, so it has no `determinant` and `transpose` gives a `mat2x3`.',
  mat3x3:
    'Builds a `mat3x3`, 3 columns of 3 components in column-major order, from 3 `vec3` columns (`column0` to `column2`), from 9 components column by column (`c0r0` to `c2r2`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is square, so `determinant` applies and `transpose` maps it to itself.',
  mat3: 'Builds a `mat3x3`, 3 columns of 3 components in column-major order, from 3 `vec3` columns (`column0` to `column2`), from 9 components column by column (`c0r0` to `c2r2`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is square, so `determinant` applies and `transpose` maps it to itself.',
  mat3x4:
    'Builds a `mat3x4`, 3 columns of 4 components in column-major order, from 3 `vec4` columns (`column0` to `column2`), from 12 components column by column (`c0r0` to `c2r3`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is not square, so it has no `determinant` and `transpose` gives a `mat4x3`.',
  mat4x2:
    'Builds a `mat4x2`, 4 columns of 2 components in column-major order, from 4 `vec2` columns (`column0` to `column3`), from 8 components column by column (`c0r0` to `c3r1`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is not square, so it has no `determinant` and `transpose` gives a `mat2x4`.',
  mat4x3:
    'Builds a `mat4x3`, 4 columns of 3 components in column-major order, from 4 `vec3` columns (`column0` to `column3`), from 12 components column by column (`c0r0` to `c3r2`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is not square, so it has no `determinant` and `transpose` gives a `mat3x4`.',
  mat4x4:
    'Builds a `mat4x4`, 4 columns of 4 components in column-major order, from 4 `vec4` columns (`column0` to `column3`), from 16 components column by column (`c0r0` to `c3r3`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is square, so `determinant` applies and `transpose` maps it to itself.',
  mat4: 'Builds a `mat4x4`, 4 columns of 4 components in column-major order, from 4 `vec4` columns (`column0` to `column3`), from 16 components column by column (`c0r0` to `c3r3`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is square, so `determinant` applies and `transpose` maps it to itself.',
  mat2x2f:
    "Builds a `mat2x2f`, the same type as `mat2x2` under WGSL's predeclared alias, in the same four ways: from 2 `vec2` columns, from 4 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat2x3f:
    "Builds a `mat2x3f`, the same type as `mat2x3` under WGSL's predeclared alias, in the same four ways: from 2 `vec3` columns, from 6 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat2x4f:
    "Builds a `mat2x4f`, the same type as `mat2x4` under WGSL's predeclared alias, in the same four ways: from 2 `vec4` columns, from 8 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat3x2f:
    "Builds a `mat3x2f`, the same type as `mat3x2` under WGSL's predeclared alias, in the same four ways: from 3 `vec2` columns, from 6 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat3x3f:
    "Builds a `mat3x3f`, the same type as `mat3x3` under WGSL's predeclared alias, in the same four ways: from 3 `vec3` columns, from 9 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat3x4f:
    "Builds a `mat3x4f`, the same type as `mat3x4` under WGSL's predeclared alias, in the same four ways: from 3 `vec4` columns, from 12 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat4x2f:
    "Builds a `mat4x2f`, the same type as `mat4x2` under WGSL's predeclared alias, in the same four ways: from 4 `vec2` columns, from 8 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat4x3f:
    "Builds a `mat4x3f`, the same type as `mat4x3` under WGSL's predeclared alias, in the same four ways: from 4 `vec3` columns, from 12 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat4x4f:
    "Builds a `mat4x4f`, the same type as `mat4x4` under WGSL's predeclared alias, in the same four ways: from 4 `vec4` columns, from 16 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  vec2: 'Builds a `vec2` from the scalars `x` and `y`, or broadcasts the single scalar `value` to both components.',
  vec3: 'Builds a `vec3` from the scalars `x`, `y` and `z`, from `xy` and `z`, from `x` and `yz`, or broadcasts the single scalar `value` to all three components.',
  vec4: 'Builds a `vec4` from the scalars `x`, `y`, `z` and `w`, from vectors and scalars such as `xyz` and `w` or `xy` and `zw`, or broadcasts the single scalar `value` to all four components.',
  vec2f:
    'A two-component vector of `f32`, same type as `vec2`. Built from lanes such as `x` and `y`, or from `value`, a scalar or a vector of another element kind.',
  vec3f:
    'A three-component vector of `f32`, same type as `vec3`. Built from lanes such as `x` and `y`, or from `value`, a scalar or a vector of another element kind.',
  vec4f:
    'A four-component vector of `f32`, same type as `vec4`. Built from lanes such as `x` and `y`, or from `value`, a scalar or a vector of another element kind.',
  vec2i:
    'Builds a `vec2i` from two `i32` scalars `x` and `y`, broadcasts the `i32` scalar `value`, or converts `value`, a `vec2` of a different element kind.',
  vec3i:
    'Builds a `vec3i` from three `i32` scalars `x`, `y` and `z`, a `vec2i` `xy` and a scalar `z`, broadcasts the `i32` scalar `value`, or converts `value`, a `vec3` of a different element kind.',
  vec4i:
    'Builds a `vec4i` from four `i32` scalars `x`, `y`, `z` and `w`, a `vec3i` `xyz` and a scalar `w`, a `vec2i` `xy` and two scalars `z` and `w`, broadcasts the `i32` scalar `value`, or converts `value`, a `vec4` of a different element kind.',
  vec2u:
    'Builds a `vec2u` from two `u32` scalars `x` and `y`, broadcasts the `u32` scalar `value`, or converts `value`, a `vec2` of a different element kind.',
  vec3u:
    'Builds a `vec3u` from three `u32` scalars `x`, `y` and `z`, a `vec2u` `xy` and a scalar `z`, broadcasts the `u32` scalar `value`, or converts `value`, a `vec3` of a different element kind.',
  vec4u:
    'Builds a `vec4u` from four `u32` scalars `x`, `y`, `z` and `w`, a `vec3u` `xyz` and a scalar `w`, a `vec2u` `xy` and two scalars `z` and `w`, broadcasts the `u32` scalar `value`, or converts `value`, a `vec4` of a different element kind.',
  vec2b:
    'Builds a `vec2b` from two `bool` scalars `x` and `y`, broadcasts the `bool` `value`, or converts `value`, a `vec2` of a different element kind (nonzero is true). A comparison of two `vec2` values yields one.',
  vec3b:
    'Builds a `vec3b` from three `bool` scalars `x`, `y` and `z`, a `vec2b` `xy` and a scalar `z`, broadcasts the `bool` `value`, or converts `value`, a `vec3` of a different element kind. A comparison of two `vec3` values yields one.',
  vec4b:
    'Builds a `vec4b` from four `bool` scalars `x`, `y`, `z` and `w`, a `vec3b` `xyz` and a scalar `w`, a `vec2b` `xy` and two scalars `z` and `w`, broadcasts the `bool` `value`, or converts `value`, a `vec4` of a different element kind. A comparison of two `vec4` values yields one.',
  vec2f64:
    'Builds a `vec2f64` from two `f64` scalars `x` and `y` or broadcasts the `f64` scalar `value` to both components; emulated in software on both GPU targets.',
  vec3f64:
    'Builds a `vec3f64` from three `f64` scalars `x`, `y` and `z`, a `vec2f64` `xy` and a scalar `z`, or broadcasts the `f64` scalar `value`; emulated in software on both GPU targets.',
  vec4f64:
    'Builds a `vec4f64` from four `f64` scalars `x`, `y`, `z` and `w`, a `vec3f64` `xyz` and a scalar `w`, a `vec2f64` `xy` and two scalars `z` and `w`, or broadcasts the `f64` scalar `value`; emulated in software on both GPU targets.',
  array:
    'Builds an `array<T, N>` from exactly N `values` of type T. Without type arguments, `array(v1, v2, ..., vN)` reads T and N off the values, as WGSL does; `array<T, N>(v1, ..., vN)` names them, and `array<T, N>()` is the zero value, every element the zero of its type. An array has the methods `map`, `forEach`, `some`, `every` and `reduce`, each a counted loop over its elements that calls the function it is handed with the element, its `i32` index and the array.',
  fill: 'Creates an `array<T, N>` where every element is `value`; requires type arguments `fill<T, N>(value)`.',
  uniform:
    'Declares a uniform binding of type T, at the optional `slot` and `binding`; use `declare const name: uniform<T>` or `const name = uniform<T>()`.',
  storage:
    'Declares a storage binding of type T, at the optional `slot` and `binding`; use `declare const name: storage<T>` for read-write access or `declare const name: storage<T, "read">` for read-only access. The access mode is part of the type, as it is in WGSL (`var<storage, read_write>`); the declaration is always `declare const`.',
  random:
    'Returns an `f32` in the range [0, 1] hashed from `seed`, an `f32`, `vec2` or `vec3`, emitted as `fract(sin(dot(seed, k)) * 43758.5453123)`. One seed is one value in the IR and NOT on a GPU: WGSL bounds `sin` to 2^-11 absolute error on [-PI, PI] and not at all outside it, which is where this hash lives, so the driver decides the answer (surface section 55 has the measurements; #181 replaces the hash with an exact integer one). There is no unseeded form: `Math.random()` without a seed does not compile.',
};
