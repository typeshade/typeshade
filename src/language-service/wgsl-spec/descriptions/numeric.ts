import type { WgslSpecFunctions } from '../types.js';

export const WGSL_SPEC_NUMERIC: WgslSpecFunctions = {
  abs: [
    { signature: 'fn abs(e: T ) -> T', parameterization: 'S is AbstractInt, AbstractFloat, i32, u32, f32, or f16\nT is S, or vecN<S>', description: 'The absolute value of `e`. Component-wise when `T` is a vector.\n\nIf `e` is a floating-point type, then the result is `e` with a positive sign bit. If `e` is an unsigned integer scalar type, then the result is `e`. If `e` is a signed integer scalar type and evaluates to the largest negative value, then the result is `e`.' },
  ],
  acos: [
    { signature: 'fn acos(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the principal value, in radians, of the inverse cosine (cos^(-1)) of `e`.\nThat is, approximates `x` with 0 ≤ `x` ≤ π, such that `cos`(`x`) = `e`.\n\nComponent-wise when `T` is a vector.' },
  ],
  acosh: [
    { signature: 'fn acosh(x: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the inverse hyperbolic cosine (cosh^(-1)) of `x`, as a hyperbolic angle.\nThat is, approximates `a` with 0 ≤ a ≤ +∞, such that `cosh`(`a`) = `x`.\n\nComponent-wise when `T` is a vector.' },
  ],
  asin: [
    { signature: 'fn asin(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the principal value, in radians, of the inverse sine (sin^(-1)) of `e`.\nThat is, approximates `x` with -π/2 ≤ `x` ≤ π/2, such that `sin`(`x`) = `e`.\n\nComponent-wise when `T` is a vector.' },
  ],
  asinh: [
    { signature: 'fn asinh(y: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the inverse hyperbolic sine (sinh^(-1)) of `y`, as a hyperbolic angle.\nThat is, approximates `a` such that `sinh`(`y`) = `a`.\n\nComponent-wise when `T` is a vector.' },
  ],
  atan: [
    { signature: 'fn atan(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the principal value, in radians, of the inverse tangent (tan^(-1)) of `e`.\nThat is, approximates `x` with − π/2 ≤ `x` ≤ π/2, such that `tan`(`x`) = `e`.\n\nComponent-wise when `T` is a vector.' },
  ],
  atan2: [
    { signature: 'fn atan2(y: T, x: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns an angle, in radians, in the interval [-π, π] whose tangent is `y`÷`x`.\n\nThe quadrant selected by the result depends on the signs of `y` and `x`. For example, the function may be implemented as:\n\n* `atan(y/x)` when `x` > 0\n* `atan(y/x)` + π when (`x` < 0) and (`y` > 0)\n* `atan(y/x)` - π when (`x` < 0) and (`y` < 0)\n\nNote: The error in the result is unbounded:\n* When `abs(x)` is very small, e.g. subnormal for its type,\n* At the origin (`x`,`y`) = (0,0), or\n* When `y` is subnormal or infinite.\n\nComponent-wise when `T` is a vector.' },
  ],
  atanh: [
    { signature: 'fn atanh(t: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the inverse hyperbolic tangent (tanh^(-1)) of `t`, as a hyperbolic angle.\nThat is, approximates `a` such that `tanh`(`a`) = `t`.\n\nComponent-wise when `T` is a vector.' },
  ],
  ceil: [
    { signature: 'fn ceil(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the ceiling of `e`. Component-wise when `T` is a vector.' },
  ],
  clamp: [
    { signature: 'fn clamp(e: T, low: T, high: T) -> T', parameterization: 'S is AbstractInt, AbstractFloat, i32, u32, f32, or f16\nT is S, or vecN<S>', description: 'Restricts the value of `e` within a range.\n\nIf `T` is an integer type, then the result is `min(max(e, low), high)`.\n\nIf `T` is a floating-point type, then the result is either `min(max(e, low), high)`, or the median of the three values `e`, `low`, `high`.\n\nComponent-wise when `T` is a vector.\n\nIf `low` is greater than `high`, then:\n* It is a shader-creation error if `low` and `high` are const-expressions.\n* It is a pipeline-creation error if `low` and `high` are override-expressions.' },
  ],
  cos: [
    { signature: 'fn cos(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the cosine of `e`, where `e` is in radians. Component-wise when `T` is a vector.' },
  ],
  cosh: [
    { signature: 'fn cosh(a: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the hyperbolic cosine of `a`, where `a` is a hyperbolic angle. Approximates the pure mathematical function (*e*^(a) + *e*^(−a))÷2, but not necessarily computed that way.\n\nComponent-wise when `T` is a vector' },
  ],
  countLeadingZeros: [
    { signature: 'fn countLeadingZeros(e: T) -> T', parameterization: '`T` is i32, u32, vecN<i32>, or vecN<u32>', description: 'The number of consecutive 0 bits starting from the most significant bit of `e`, when `T` is a scalar type.\nComponent-wise when `T` is a vector.\nAlso known as "clz" in some languages.' },
  ],
  countOneBits: [
    { signature: 'fn countOneBits(e: T) -> T', parameterization: '`T` is i32, u32, vecN<i32>, or vecN<u32>', description: 'The number of 1 bits in the representation of `e`.\nAlso known as "population count".\nComponent-wise when `T` is a vector.' },
  ],
  countTrailingZeros: [
    { signature: 'fn countTrailingZeros(e: T) -> T', parameterization: '`T` is i32, u32, vecN<i32>, or vecN<u32>', description: 'The number of consecutive 0 bits starting from the least significant bit of `e`, when `T` is a scalar type.\nComponent-wise when `T` is a vector.\nAlso known as "ctz" in some languages.' },
  ],
  cross: [
    { signature: 'fn cross(a: vec3<T>, b: vec3<T>) -> vec3<T>', parameterization: '`T` is AbstractFloat, f32, or f16', description: 'Returns the cross product of `e1` and `e2`.' },
  ],
  degrees: [
    { signature: 'fn degrees(e1: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Converts radians to degrees, approximating `e1` × 180 ÷ π. Component-wise when `T` is a vector' },
  ],
  determinant: [
    { signature: 'fn determinant(e: matCxC<T>) -> T', parameterization: '`T` is AbstractFloat, f32, or f16', description: 'Returns the determinant of `e`.' },
  ],
  distance: [
    { signature: 'fn distance(e1: T, e2: T) -> S', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the distance between `e1` and `e2` (e.g. `length(e1 - e2)`).\n\nThe domain is all vectors (`e1`,`e2`) where the subtraction `e1`−`e2` is valid. That is, the set of all vectors except where `e1[i]` and `e2[i]` are the same infinite value, for some component `i`.' },
  ],
  dot: [
    { signature: 'fn dot(e1: vecN<T>, e2: vecN<T>) -> T', parameterization: '`T` is AbstractInt, AbstractFloat, i32, u32, f32, or f16', description: 'Returns the dot product of `e1` and `e2`.' },
  ],
  dot4I8Packed: [
    { signature: 'fn dot4I8Packed(e1: u32, e2: u32) -> i32', parameterization: '', description: '`e1` and `e2` are interpreted as vectors with four 8-bit signed integer components. Return the signed integer dot product of these two vectors. Each component is sign-extended to i32 before performing the multiply, and then the add operations are done in WGSL i32 (the addition cannot overflow since the result is mathematically guaranteed to be in the range from -65024 to 65536, which lies within the range of numbers that can be represented by i32).' },
  ],
  dot4U8Packed: [
    { signature: 'fn dot4U8Packed(e1: u32, e2: u32) -> u32', parameterization: '', description: '`e1` and `e2` are interpreted as vectors with four 8-bit unsigned integer components. Return the unsigned integer dot product of these two vectors.' },
  ],
  exp: [
    { signature: 'fn exp(e1: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the natural exponentiation of `e1` (e.g. `e`^(`e1`)). Component-wise when `T` is a vector.' },
  ],
  exp2: [
    { signature: 'fn exp2(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns 2 raised to the power `e` (e.g. `2`^(`e`)). Component-wise when `T` is a vector.' },
  ],
  extractBits: [
    { signature: 'fn extractBits(e: T, offset: u32, count: u32) -> T', parameterization: '`T` is i32 or vecN<i32>', description: 'Reads bits from an integer, with sign extension.\n\nWhen `T` is a scalar type, then:\n- `w` is the bit width of `T`\n- `o = min(offset, w)`\n- `c = min(count, w - o)`\n- The result is 0 if `c` is 0.\n- Otherwise, bits `0..c - 1` of the result are copied from bits `o..o + c - 1` of `e`. Other bits of the result are the same as bit `c - 1` of the result.\n\nComponent-wise when `T` is a vector.\n\nIf `count` + `offset` is greater than `w`, then:\n* It is a shader-creation error if `count` and `offset` are const-expressions.\n* It is a pipeline-creation error if `count` and `offset` are override-expressions.' },
    { signature: 'fn extractBits(e: T, offset: u32, count: u32) -> T', parameterization: '`T` is u32 or vecN<u32>', description: 'Reads bits from an integer, without sign extension.\n\nWhen `T` is a scalar type, then:\n- `w` is the bit width of `T`\n- `o = min(offset, w)`\n- `c = min(count, w - o)`\n- The result is 0 if `c` is 0.\n- Otherwise, bits `0..c - 1` of the result are copied from bits `o..o + c - 1` of `e`. Other bits of the result are 0.\n\nComponent-wise when `T` is a vector.\n\nIf `count` + `offset` is greater than `w`, then:\n* It is a shader-creation error if `count` and `offset` are const-expressions.\n* It is a pipeline-creation error if `count` and `offset` are override-expressions.' },
  ],
  faceForward: [
    { signature: 'fn faceForward(e1: T, e2: T, e3: T) -> T', parameterization: '`T` is vecN<AbstractFloat>, vecN<f32>, or vecN<f16>', description: 'Returns `e1` if `dot(e2, e3)` is negative, and `-e1` otherwise.' },
  ],
  firstLeadingBit: [
    { signature: 'fn firstLeadingBit(e: T) -> T', parameterization: '`T` is i32 or vecN<i32>', description: 'For scalar `T`, the result is:\n- -1 if `e` is 0 or -1.\n- Otherwise the position of the most significant bit in `e` that is different from `e`\'s sign bit.\n\nComponent-wise when `T` is a vector.' },
    { signature: 'fn firstLeadingBit(e: T) -> T', parameterization: '`T` is u32 or vecN<u32>', description: 'For scalar `T`, the result is:\n- `T(-1)` if `e` is zero.\n- Otherwise the position of the most significant 1 bit in `e`.\n\nComponent-wise when `T` is a vector.' },
  ],
  firstTrailingBit: [
    { signature: 'fn firstTrailingBit(e: T) -> T', parameterization: '`T` is i32, u32, vecN<i32>, or vecN<u32>', description: 'For scalar `T`, the result is:\n- `T(-1)` if `e` is zero.\n- Otherwise the position of the least significant 1 bit in `e`.\n\nComponent-wise when `T` is a vector.' },
  ],
  floor: [
    { signature: 'fn floor(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the floor of `e`. Component-wise when `T` is a vector.' },
  ],
  fma: [
    { signature: 'fn fma(e1: T, e2: T, e3: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns `e1 * e2 + e3`. Component-wise when `T` is a vector.\n\nNote: The name `fma` is short for "fused multiply add".\n\nNote: The IEEE-754 `fusedMultiplyAdd` operation computes the intermediate results as if with unbounded range and precision, and only the final result is rounded to a value in the destination type. However, the [§ floating-point-accuracy](https://gpuweb.github.io/gpuweb/wgsl/#floating-point-accuracy) rule for `fma` allows an implementation which performs an ordinary multiply to the target type followed by an ordinary addition. In this case the intermediate result values may overflow or lose accuracy, and the overall operation is not "fused" at all.' },
  ],
  fract: [
    { signature: 'fn fract(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the fractional part of `e`, computed as `e - floor(e)`.\nComponent-wise when `T` is a vector.' },
  ],
  frexp: [
    { signature: 'fn frexp(e: T) -> __frexp_result_f32', parameterization: '`T` is f32', description: 'Splits `e` into a fraction and an exponent.\n\n* When `e` is zero, the fraction is zero.\n* When `e` is non-zero and normal, `e` = `fraction * 2`^(`exponent`), where the fraction is in the range [0.5, 1.0) or (-1.0, -0.5].\n* Otherwise, `e` is subnormal, NaN, or infinite. The result fraction and exponent are indeterminate values.\n\nReturns the `__frexp_result_f32` built-in structure, defined as follows:\n\n```wgsl\nstruct __frexp_result_f32 {\n  fract : f32, // fraction part\n  exp : i32    // exponent part\n}\n```\n\nNote: A mnemonic for the name `frexp` is "**fr**action and **exp**onent".' },
    { signature: 'fn frexp(e: T) -> __frexp_result_f16', parameterization: '`T` is f16', description: 'Splits `e` into a fraction and an exponent.\n\n* When `e` is zero, the fraction is zero.\n* When `e` is non-zero and normal, `e` = `fraction * 2`^(`exponent`), where the fraction is in the range [0.5, 1.0) or (-1.0, -0.5].\n* Otherwise, `e` is subnormal, NaN, or infinite. The result fraction and exponent are indeterminate values.\n\nReturns the `__frexp_result_f16` built-in structure, defined as if as follows:\n\n```wgsl\nstruct __frexp_result_f16 {\n  fract : f16, // fraction part\n  exp : i32    // exponent part\n}\n```\n\nNote: A mnemonic for the name `frexp` is "**fr**action and **exp**onent".' },
    { signature: 'fn frexp(e: T) -> __frexp_result_abstract', parameterization: '`T` is AbstractFloat', description: 'Splits `e` into a fraction and an exponent.\n\n* When `e` is zero, the fraction is zero.\n* When `e` is non-zero and normal, `e` = `fraction * 2`^(`exponent`), where the fraction is in the range [0.5, 1.0) or (-1.0, -0.5].\n* When `e` is subnormal, the fraction and exponent are have unbounded error. The fraction may be any AbstractFloat value, and the exponent may be any AbstractInt value.\n\nNote: AbstractFloat expressions resulting in infinity or NaN cause a shader-creation error.\n\nReturns the `__frexp_result_abstract` built-in structure, defined as follows:\n\n```wgsl\nstruct __frexp_result_abstract {\n  fract : AbstractFloat, // fraction part\n  exp : AbstractInt      // exponent part\n}\n```\n\nNote: A mnemonic for the name `frexp` is "**fr**action and **exp**onent".' },
    { signature: 'fn frexp(e: T) -> __frexp_result_vecN_f32', parameterization: '`T` is vecN<f32>', description: 'Splits components `ei` of `e` into a fraction and an exponent.\n\n* When `ei` is zero, the fraction is zero.\n* When `ei` is non-zero and normal, `ei` = `fraction * 2`^(`exponent`), where the fraction is in the range [0.5, 1.0) or (-1.0, -0.5].\n* Otherwise, `ei` is NaN or infinite. The result fraction and exponent are indeterminate values.\n\nReturns the `__frexp_result_vecN_f32` built-in structure, defined as follows:\n\n```wgsl\nstruct __frexp_result_vecN_f32 {\n  fract : vecN<f32>, // fraction part\n  exp : vecN<i32>    // exponent part\n}\n```\n\nNote: A mnemonic for the name `frexp` is "**fr**action and **exp**onent".' },
    { signature: 'fn frexp(e: T) -> __frexp_result_vecN_f16', parameterization: '`T` is vecN<f16>', description: 'Splits components `ei` of `e` into a fraction and an exponent.\n\n* When `ei` is zero, the fraction is zero.\n* When `ei` is non-zero and normal, `ei` = `fraction * 2`^(`exponent`), where the fraction is in the range [0.5, 1.0) or (-1.0, -0.5].\n* Otherwise, `ei` is NaN or infinite. The result fraction and exponent are indeterminate values.\n\nReturns the `__frexp_result_vecN_f16` built-in structure, defined as if as follows:\n\n```wgsl\nstruct __frexp_result_vecN_f16 {\n  fract : vecN<f16>, // fraction part\n  exp : vecN<i32>    // exponent part\n}\n```\n\nNote: A mnemonic for the name `frexp` is "**fr**action and **exp**onent".' },
    { signature: 'fn frexp(e: T) -> __frexp_result_vecN_abstract', parameterization: '`T` is vecN<AbstractFloat>', description: 'Splits components `ei` of `e` into a fraction and an exponent.\n\n* When `ei` is zero, the fraction is zero.\n* When `ei` is non-zero and normal, `ei` = `fraction * 2`^(`exponent`), where the fraction is in the range [0.5, 1.0) or (-1.0, -0.5].\n* When `ei` is subnormal, the fraction and exponent are have unbounded error. The fraction may be any AbstractFloat value, and the exponent may be any AbstractInt value.\n\nNote: AbstractFloat expressions resulting in infinity or NaN cause a shader-creation error.\n\nReturns the `__frexp_result_vecN_abstract` built-in structure, defined as follows:\n\n```wgsl\nstruct __frexp_result_vecN_abstract {\n  fract : vecN<AbstractFloat>, // fraction part\n  exp : vecN<AbstractInt>      // exponent part\n}\n```\n\nNote: A mnemonic for the name `frexp` is "**fr**action and **exp**onent".' },
  ],
  insertBits: [
    { signature: 'fn insertBits(e: T, newbits: T, offset: u32, count: u32) -> T', parameterization: '`T` is i32, u32, vecN<i32>, or vecN<u32>', description: 'Sets bits in an integer.\n\nWhen `T` is a scalar type, then:\n- `w` is the bit width of `T`\n- `o = min(offset, w)`\n- `c = min(count, w - o)`\n- The result is `e` if `c` is 0.\n- Otherwise, bits `o..o + c - 1` of the result are copied from bits `0..c - 1` of `newbits`. Other bits of the result are copied from `e`.\n\nComponent-wise when `T` is a vector.\n\nIf `count` + `offset` is greater than `w`, then:\n* It is a shader-creation error if `count` and `offset` are const-expressions.\n* It is a pipeline-creation error if `count` and `offset` are override-expressions.' },
  ],
  inverseSqrt: [
    { signature: 'fn inverseSqrt(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the reciprocal of `sqrt(e)`. Component-wise when `T` is a vector.' },
  ],
  ldexp: [
    { signature: 'fn ldexp(e1: T, e2: I) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>\n`I` is AbstractInt, i32, vecN<AbstractInt>, or vecN<i32>\n`I` is a vector if and only if `T` is a vector\n`T` can only be abstract if `I` is also abstract and vice versa\n\nNote: If either parameter is concrete then the other parameter will undergo automatic conversion to a concrete type (if applicable) and the result will be a concrete type.', description: 'Returns `e1 * 2`^(`e2`), except:\n* The result may be zero if `e2` + *bias* ≤ 0.\n* If `e2` > *bias* + 1\n  * It is a shader-creation error if `e2` is a const-expression.\n  * It is a pipeline-creation error if `e2` is an override-expression.\n  * Otherwise the result is an indeterminate value for `T`.\n\nHere, *bias* is the exponent bias of the floating point format:\n* 15 for `f16`\n* 127 for `f32`\n* 1023 for AbstractFloat, when AbstractFloat is IEEE-754 binary64\n\nIf `x` is zero or a finite normal value for its type, then:\n\n> x = ldexp(frexp(x).fract, frexp(x).exp)\n\nComponent-wise when `T` is a vector.\n\nNote: A mnemonic for the name `ldexp` is "load exponent". The name may have been taken from the corresponding instruction in the floating point unit of the PDP-11.' },
  ],
  length: [
    { signature: 'fn length(e: T) -> S', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the length of `e`.\nEvaluates to the absolute value of `e` if `T` is scalar.\nEvaluates to `sqrt(e[0]`^(`2`) `+ e[1]`^(`2`) `+ ...)` if `T` is a vector type.\n\nNote: The scalar case may be evaluated as `sqrt(e * e)`, which may unnecessarily overflow or lose accuracy.' },
  ],
  log: [
    { signature: 'fn log(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the natural logarithm of `e`. Component-wise when `T` is a vector.' },
  ],
  log2: [
    { signature: 'fn log2(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the base-2 logarithm of `e`. Component-wise when `T` is a vector.' },
  ],
  max: [
    { signature: 'fn max(e1: T, e2: T) -> T', parameterization: 'S is AbstractInt, AbstractFloat, i32, u32, f32, or f16\nT is S, or vecN<S>', description: 'Returns `e2` if `e1` is less than `e2`, and `e1` otherwise. Component-wise when `T` is a vector.\n\nIf `e1` and `e2` are floating-point values, then:\n* If both `e1` and `e2` are subnormal, then the result may be *either* value.' },
  ],
  min: [
    { signature: 'fn min(e1: T, e2: T) -> T', parameterization: 'S is AbstractInt, AbstractFloat, i32, u32, f32, or f16\nT is S, or vecN<S>', description: 'Returns `e2` if `e2` is less than `e1`, and `e1` otherwise. Component-wise when `T` is a vector.\n\nIf `e1` and `e2` are floating-point values, then:\n* If both `e1` and `e2` are subnormal, then the result may be *either* value.' },
  ],
  mix: [
    { signature: 'fn mix(e1: T, e2: T, e3: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the linear blend of `e1` and `e2` (e.g. `e1 * (T(1) - e3) + e2 * e3`). Component-wise when `T` is a vector.' },
    { signature: 'fn mix(e1: T2, e2: T2, e3: T) -> T2', parameterization: '`T` is AbstractFloat, f32, or f16\n`T2` is vecN<T>', description: 'Returns the component-wise linear blend of `e1` and `e2`, using scalar blending factor `e3` for each component.\nSame as `mix(e1, e2, T2(e3))`.' },
  ],
  modf: [
    { signature: 'fn modf(e: T) -> __modf_result_f32', parameterization: '`T` is f32', description: 'Splits `e` into fractional and whole number parts.\n\nThe whole part is [trunc](https://gpuweb.github.io/gpuweb/wgsl/#trunc-builtin)(`e`), and the fractional part is `e` - [trunc](https://gpuweb.github.io/gpuweb/wgsl/#trunc-builtin)(`e`).\n\nReturns the `__modf_result_f32` built-in structure, defined as follows:\n\n```wgsl\nstruct __modf_result_f32 {\n  fract : f32, // fractional part\n  whole : f32  // whole part\n}\n```' },
    { signature: 'fn modf(e: T) -> __modf_result_f16', parameterization: '`T` is f16', description: 'Splits `e` into fractional and whole number parts.\n\nThe whole part is [trunc](https://gpuweb.github.io/gpuweb/wgsl/#trunc-builtin)(`e`), and the fractional part is `e` - [trunc](https://gpuweb.github.io/gpuweb/wgsl/#trunc-builtin)(`e`).\n\nReturns the `__modf_result_f16` built-in structure, defined as if as follows:\n\n```wgsl\nstruct __modf_result_f16 {\n  fract : f16, // fractional part\n  whole : f16  // whole part\n}\n```' },
    { signature: 'fn modf(e: T) -> __modf_result_abstract', parameterization: '`T` is AbstractFloat', description: 'Splits `e` into fractional and whole number parts.\n\nThe whole part is [trunc](https://gpuweb.github.io/gpuweb/wgsl/#trunc-builtin)(`e`), and the fractional part is `e` - [trunc](https://gpuweb.github.io/gpuweb/wgsl/#trunc-builtin)(`e`).\n\nReturns the `__modf_result_abstract` built-in structure, defined as follows:\n\n```wgsl\nstruct __modf_result_abstract {\n  fract : AbstractFloat, // fractional part\n  whole : AbstractFloat  // whole part\n}\n```' },
    { signature: 'fn modf(e: T) -> __modf_result_vecN_f32', parameterization: '`T` is vecN<f32>', description: 'Splits the components of `e` into fractional and whole number parts.\n\nThe `i`\'th component of the whole and fractional parts equal the whole and fractional parts of `modf(e[i])`.\n\nReturns the `__modf_result_vecN_f32` built-in structure, defined as follows:\n\n```wgsl\nstruct __modf_result_vecN_f32 {\n  fract : vecN<f32>, // fractional part\n  whole : vecN<f32>  // whole part\n}\n```' },
    { signature: 'fn modf(e: T) -> __modf_result_vecN_f16', parameterization: '`T` is vecN<f16>', description: 'Splits the components of `e` into fractional and whole number parts.\n\nThe `i`\'th component of the whole and fractional parts equal the whole and fractional parts of `modf(e[i])`.\n\nReturns the `__modf_result_vecN_f16` built-in structure, defined as if as follows:\n\n```wgsl\nstruct __modf_result_vecN_f16 {\n  fract : vecN<f16>, // fractional part\n  whole : vecN<f16>  // whole part\n}\n```' },
    { signature: 'fn modf(e: T) -> __modf_result_vecN_abstract', parameterization: '`T` is vecN<AbstractFloat>', description: 'Splits the components of `e` into fractional and whole number parts.\n\nThe `i`\'th component of the whole and fractional parts equal the whole and fractional parts of `modf(e[i])`.\n\nReturns the `__modf_result_vecN_abstract` built-in structure, defined as follows:\n\n```wgsl\nstruct __modf_result_vecN_abstract {\n  fract : vecN<AbstractFloat>, // fractional part\n  whole : vecN<AbstractFloat>  // whole part\n}\n```' },
  ],
  normalize: [
    { signature: 'fn normalize(e: vecN<T> ) -> vecN<T>', parameterization: '`T` is AbstractFloat, f32, or f16', description: 'Returns a unit vector in the same direction as `e`.\n\nThe domain is all vectors except the zero vector.' },
  ],
  pow: [
    { signature: 'fn pow(e1: T, e2: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns `e1` raised to the power `e2`. Component-wise when `T` is a vector.' },
  ],
  quantizeToF16: [
    { signature: 'fn quantizeToF16(e: T) -> T', parameterization: '`T` is f32 or vecN<f32>', description: 'Quantizes a 32-bit floating point value `e` as if `e` were converted to a IEEE-754 binary16 value, and then converted back to a IEEE-754 binary32 value.\n\nIf `e` is outside the finite range of binary16, then:\n* It is a shader-creation error if `e` is a const-expression.\n* It is a pipeline-creation error if `e` is an override-expression.\n* Otherwise the result is an indeterminate value for `T`.\n\nThe intermediate binary16 value may be flushed to zero, i.e. the final result may be zero if the intermediate binary16 value is subnormal.\n\nSee [§ floating-point-conversion](https://gpuweb.github.io/gpuweb/wgsl/#floating-point-conversion).\n\nComponent-wise when `T` is a vector.' },
  ],
  radians: [
    { signature: 'fn radians(e1: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Converts degrees to radians, approximating `e1` × π ÷ 180. Component-wise when `T` is a vector' },
  ],
  reflect: [
    { signature: 'fn reflect(e1: T, e2: T) -> T', parameterization: '`T` is vecN<AbstractFloat>, vecN<f32>, or vecN<f16>', description: 'For the incident vector `e1` and surface orientation `e2`, returns the reflection direction `e1 - 2 * dot(e2, e1) * e2`.' },
  ],
  refract: [
    { signature: 'fn refract(e1: T, e2: T, e3: I) -> T', parameterization: '`T` is vecN<I>\n`I` is AbstractFloat, f32, or f16', description: 'For the incident vector `e1` and surface normal `e2`, and the ratio of indices of refraction `e3`, let `k = 1.0 - e3 * e3 * (1.0 - dot(e2, e1) * dot(e2, e1))`. If `k < 0.0`, returns the refraction vector 0.0, otherwise return the refraction vector `e3 * e1 - (e3 * dot(e2, e1) + sqrt(k)) * e2`. The incident vector `e1` and the normal `e2` should be normalized for desired results according to Snell\'s Law; otherwise, the results may not conform to expected physical behavior.' },
  ],
  reverseBits: [
    { signature: 'fn reverseBits(e: T) -> T', parameterization: '`T` is i32, u32, vecN<i32>, or vecN<u32>', description: 'Reverses the bits in `e`:  The bit at position `k` of the result equals the bit at position `31 -k` of `e`.\nComponent-wise when `T` is a vector.' },
  ],
  round: [
    { signature: 'fn round(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Result is the integer `k` nearest to `e`, as a floating point value.\nWhen `e` lies halfway between integers `k` and `k + 1`, the result is `k` when `k` is even, and `k + 1` when `k` is odd.\nComponent-wise when `T` is a vector.' },
  ],
  saturate: [
    { signature: 'fn saturate(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns `clamp(e, 0.0, 1.0)`. Component-wise when `T` is a vector.' },
  ],
  sign: [
    { signature: 'fn sign(e: T) -> T', parameterization: 'S is AbstractInt, AbstractFloat, i32, f32, or f16\nT is S, or vecN<S>', description: 'Result is:\n- 1 when `e` > 0\n- 0 when `e` = 0\n- -1 when `e` < 0\n\nComponent-wise when `T` is a vector.' },
  ],
  sin: [
    { signature: 'fn sin(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the sine of `e`, where `e` is in radians. Component-wise when `T` is a vector.' },
  ],
  sinh: [
    { signature: 'fn sinh(a: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the hyperbolic sine of `a`, where `a` is a hyperbolic angle. Approximates the pure mathematical function (*e*^(a) − *e*^(−a))÷2, but not necessarily computed that way.\n\nComponent-wise when `T` is a vector.' },
  ],
  smoothstep: [
    { signature: 'fn smoothstep(edge0: T, edge1: T, x: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the smooth Hermite interpolation between 0 and 1. Component-wise when `T` is a vector.\n\nFor scalar `T`, the result is `t * t * (3.0 - 2.0 * t)`,\nwhere `t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0)`.\n\nQualitatively:\n* When `edge0` < `edge1`, the function is 0 for `x` below `edge0`, then smoothly rises until `x` reaches `edge1`, and remains at 1 afterward.\n* When `edge0` > `edge1`, the function is 1 for `x` below `edge1`, then smoothly descends until `x` reaches `edge0`, and remains at 0 afterward.\n\nIf `edge0` = `edge1`:\n* It is a shader-creation error if `edge0` and `edge1` are const-expressions.\n* It is a pipeline-creation error if `edge0` and `edge1` are override-expressions.\n* Otherwise, the result is an indeterminate value for `T`. In this case the computation performs a floating point division by zero, and the Finite Math Assumption applies.' },
  ],
  sqrt: [
    { signature: 'fn sqrt(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the square root of `e`. Component-wise when `T` is a vector.' },
  ],
  step: [
    { signature: 'fn step(edge: T, x: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns 1.0 if `edge` ≤ `x`, and 0.0 otherwise. Component-wise when `T` is a vector.' },
  ],
  tan: [
    { signature: 'fn tan(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the tangent of `e`, where `e` is in radians. Component-wise when `T` is a vector.' },
  ],
  tanh: [
    { signature: 'fn tanh(a: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns the hyperbolic tangent of `a`, where `a` is a hyperbolic angle. Approximates the pure mathematical function (*e*^(a) − *e*^(−a)) ÷ (*e*^(a) + *e*^(−a)) but not necessarily computed that way.\n\nComponent-wise when `T` is a vector.' },
  ],
  transpose: [
    { signature: 'fn transpose(e: matRxC<T>) -> matCxR<T>', parameterization: '`T` is AbstractFloat, f32, or f16', description: 'Returns the transpose of `e`.' },
  ],
  trunc: [
    { signature: 'fn trunc(e: T) -> T', parameterization: 'S is AbstractFloat, f32, or f16\nT is S or vecN<S>', description: 'Returns truncate(`e`), the nearest whole number whose absolute value is less than or equal to the absolute value of `e`. Component-wise when `T` is a vector.' },
  ],
};
