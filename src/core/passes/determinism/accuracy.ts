import type { DeterminismAccuracy } from './types.js';

const UNBOUNDED: DeterminismAccuracy = {
  kind: 'unbounded',
  bound: 'no bound: the spec asks only for a pragmatically useful result',
};
const FILTERED: DeterminismAccuracy = {
  kind: 'filtered',
  bound: 'texture filtering and level of detail selection are implementation-defined',
};
const GATHERED: DeterminismAccuracy = {
  kind: 'filtered',
  bound:
    'the four texel values are read unfiltered, but which four the level 0 footprint selects, and the edge and cube corner handling, follow texture sampling',
};
const EXACT: DeterminismAccuracy = { kind: 'exact' };

const POW_NOTE =
  "outside WGSL's domain (x < 0; x = 1 with y infinite; x infinite with y = 0), on GLSL ES 3.00 also at x = 0 with y <= 0, at an infinite result, which the bound inherited from exp2(y * log2(x)) does not hold, and in the sign of a zero, which no target is held to, a driver may give another value than the CPU tiers, which give ECMA-262's: measured on Tint and on WebGL2 over SwiftShader, eleven special pairs part: (-2)^3 was 8 (CPU -8), (-2)^0.5 was 1.4142138 (CPU NaN), 1^Infinity, 1^-Infinity, 1^NaN and (-1)^Infinity were +Infinity (CPU NaN), Infinity^0 was +Infinity (CPU 1), (-0)^3 was +0 (CPU -0), 0^-1 and (-0)^-1 were 2^127 (CPU +Infinity and -Infinity), and (-Infinity)^3 was +Infinity (CPU -Infinity)";

const BITCAST_EXACT: DeterminismAccuracy = {
  kind: 'exact',
  note:
    'one answer for a finite, normal f32; a NaN or subnormal bit pattern has no fixed answer ' +
    '(WGSL §15.7.2, GLSL ES 3.00 §2.1.1), so keep an integer word in a storage<array<u32>> binding',
};

const HALF_NOTE =
  'GLSL ES 3.00 rounds the scaled value with round(), whose exact half goes in an implementation-chosen direction; WGSL takes floor(0.5 + x), so an input that lands on a half may pack one step apart';

const UNORM_HALF_NOTE =
  'the GLSL ES 3.00 spelling is a helper function that computes floor(0.5 + 255 * clamp(e, 0, 1)), which is the rule WGSL states, while a WGSL driver rounds the same exact half to EVEN; swept at runtime over 511 inputs e = f32(i) / 510, both e and the f32 product clamp(e, 0, 1) * 255 come back bit-identical from the two targets, so nothing upstream of the rounding differs; 66 of those products land exactly on k + 0.5, and on the 34 with an even k the builtin answers k while the GLSL helper AND a WGSL inline of the same formula answer k + 1 (i = 1 packs 0 against 1, i = 5 packs 2 against 3)';

const SNORM_HALF_NOTE =
  'the GLSL ES 3.00 spelling is a helper function that computes floor(0.5 + 127 * clamp(e, -1, 1)), which is the rule WGSL states, while a WGSL driver rounds the same exact half to EVEN; swept at runtime over 509 inputs e = (f32(i) - 254) / 254, both e and the f32 product come back bit-identical from the two targets, 244 products land exactly on a half and 122 of them part — at a product of -125.5 the builtin packs the byte 130, which is -126, the even one, and the GLSL helper and a WGSL inline of the formula pack 131, which is -125';

const QUANTIZE_NOTE =
  'GLSL ES 3.00 has no such builtin and the backend spells it as packHalf2x16 then unpackHalf2x16, one component at a time; measured against a WGSL driver, the two part in three places — a value exactly halfway between two binary16 neighbours (the GLSL round trip rounds to nearest even, the driver moved), a magnitude above the largest finite binary16 (WGSL gives an infinity, the GLSL round trip a NaN), and a magnitude below the smallest normal one (the driver flushed it to zero, the GLSL round trip kept the subnormal)';

const F32_ACCURACY: Readonly<Record<string, DeterminismAccuracy>> = {
  '/': { kind: 'ulp', bound: '2.5 ULP for a divisor with magnitude in [2^-126, 2^126]' },
  '%': { kind: 'inherited', bound: 'inherited from x - y * trunc(x / y)' },
  acos: {
    kind: 'absolute',
    bound: 'the worse of 6.77e-5 absolute error and atan2(sqrt(1 - x * x), x)',
  },
  acosh: { kind: 'inherited', bound: 'inherited from log(x + sqrt(x * x - 1))' },
  asin: {
    kind: 'absolute',
    bound: 'the worse of 6.81e-5 absolute error and atan2(x, sqrt(1 - x * x))',
  },
  asinh: { kind: 'inherited', bound: 'inherited from log(x + sqrt(x * x + 1))' },
  atan: { kind: 'ulp', bound: '4096 ULP' },
  atan2: { kind: 'ulp', bound: '4096 ULP for |x| in [2^-126, 2^126] and a finite normal y' },
  atanh: { kind: 'inherited', bound: 'inherited from log((1 + x) / (1 - x)) * 0.5' },
  cos: { kind: 'absolute', bound: '2^-11 absolute error for x in [-π, π]' },
  cosh: { kind: 'inherited', bound: 'inherited from (exp(x) + exp(-x)) * 0.5' },
  cross: { kind: 'inherited', bound: 'inherited from x[i] * y[j] - x[j] * y[i]' },
  degrees: { kind: 'inherited', bound: 'inherited from x * 57.295779513082322865' },
  determinant: UNBOUNDED,
  distance: { kind: 'inherited', bound: 'inherited from length(x - y)' },
  dot: { kind: 'inherited', bound: 'inherited from the sum of x[i] * y[i]' },
  dpdx: UNBOUNDED,
  dpdxCoarse: UNBOUNDED,
  dpdxFine: UNBOUNDED,
  dpdy: UNBOUNDED,
  dpdyCoarse: UNBOUNDED,
  dpdyFine: UNBOUNDED,
  exp: { kind: 'ulp', bound: '3 + 2 * |x| ULP' },
  exp2: { kind: 'ulp', bound: '3 + 2 * |x| ULP' },
  faceForward: { kind: 'inherited', bound: 'inherited from select(-x, x, dot(z, y) < 0)' },
  fma: {
    kind: 'inherited',
    bound: 'inherited from x * y + z',
    note: 'GLSL ES 3.00 has no fma and the backend spells it a * b + c, which its §4.5.1 lets be one fused or two correctly rounded operations, the same room WGSL leaves fma',
  },
  fract: {
    kind: 'inherited',
    bound:
      'inherited from x - floor(x): one value for x >= 0 and for a negative x whose fraction fits 24 bits, and 1 or 1 - 2^-24 for a tiny negative x',
  },
  fwidth: UNBOUNDED,
  fwidthCoarse: UNBOUNDED,
  fwidthFine: UNBOUNDED,
  inverseSqrt: { kind: 'ulp', bound: '2 ULP' },
  ldexp: EXACT,
  length: {
    kind: 'inherited',
    bound: 'inherited from sqrt(dot(x, x)) for a vector, sqrt(x * x) for a scalar',
  },
  log: { kind: 'absolute', bound: '2^-21 absolute error for x in [0.5, 2], 3 ULP outside it' },
  log2: { kind: 'absolute', bound: '2^-21 absolute error for x in [0.5, 2], 3 ULP outside it' },
  mix: { kind: 'inherited', bound: 'inherited from x * (1 - z) + y * z' },
  mod: {
    kind: 'inherited',
    bound: 'inherited from x - y * floor(x / y)',
    note: 'spelled x - y * floor(x / y) on WGSL and mod(x, y) on GLSL ES 3.00; both inherit from that formula',
  },
  normalize: { kind: 'inherited', bound: 'inherited from x / length(x)' },
  pack2x16snorm: { kind: 'target', bound: 'correct result', note: HALF_NOTE },
  pack2x16unorm: { kind: 'target', bound: 'correct result', note: HALF_NOTE },
  pack4x8unorm: { kind: 'target', bound: 'correct result', note: UNORM_HALF_NOTE },
  pack4x8snorm: { kind: 'target', bound: 'correct result', note: SNORM_HALF_NOTE },
  quantizeToF16: { kind: 'target', bound: 'correct result', note: QUANTIZE_NOTE },
  quantizeToF16Vec2: { kind: 'target', bound: 'correct result', note: QUANTIZE_NOTE },
  quantizeToF16Vec3: { kind: 'target', bound: 'correct result', note: QUANTIZE_NOTE },
  quantizeToF16Vec4: { kind: 'target', bound: 'correct result', note: QUANTIZE_NOTE },
  pow: { kind: 'inherited', bound: 'inherited from exp2(y * log2(x))', note: POW_NOTE },
  radians: { kind: 'inherited', bound: 'inherited from x * 0.017453292519943295474' },
  reflect: { kind: 'inherited', bound: 'inherited from x - 2 * dot(x, y) * y' },
  refract: {
    kind: 'inherited',
    bound:
      'inherited from z * x - (z * dot(y, x) + sqrt(k)) * y, k = 1 - z * z * (1 - dot(y, x) * dot(y, x))',
  },
  sin: { kind: 'absolute', bound: '2^-11 absolute error for x in [-π, π]' },
  sinh: { kind: 'inherited', bound: 'inherited from (exp(x) - exp(-x)) * 0.5' },
  smoothstep: {
    kind: 'inherited',
    bound: 'inherited from t * t * (3 - 2 * t), t = clamp((x - edge0) / (edge1 - edge0), 0, 1)',
    note: 'with edge0 equal to edge1 the formula divides by zero, so the compiler fixes the value on every target and on the CPU oracle: 1 where x is above the edge, and 0 elsewhere (Rule 11.27)',
  },
  sqrt: { kind: 'inherited', bound: 'inherited from 1 / inverseSqrt(x)' },
  tan: { kind: 'inherited', bound: 'inherited from sin(x) / cos(x)' },
  tanh: { kind: 'absolute', bound: 'the worse of 1e-5 absolute error and sinh(x) / cosh(x)' },
  unpack2x16snorm: { kind: 'ulp', bound: '3 ULP' },
  unpack2x16unorm: { kind: 'ulp', bound: '3 ULP' },
  unpack4x8snorm: { kind: 'ulp', bound: '3 ULP' },
  unpack4x8unorm: { kind: 'ulp', bound: '3 ULP' },
};

const MATRIX_PRODUCT: Readonly<Record<string, DeterminismAccuracy>> = {
  'mat * vec': {
    kind: 'inherited',
    bound: 'inherited from dot(transpose(m)[i], v) for component i',
  },
  'vec * mat': { kind: 'inherited', bound: 'inherited from dot(v, m[i]) for component i' },
  'mat * mat': {
    kind: 'inherited',
    bound: 'inherited from the matrix product, each element a sum of products',
  },
};

const EXACT_PREFIXES: readonly string[] = [
  'subgroup',
  'textureLoad',
  'textureDimensions',
  'textureNum',
  'textureStore',
  'atomic',
  'storageFetch',
  'bitcast',
  'f64',
];

const EXACT_OPS: ReadonlySet<string> = new Set([
  '+',
  '-',
  '*',
  '&',
  '|',
  '^',
  '<<',
  '>>',
  'abs',
  'ceil',
  'floor',
  'trunc',
  'round',
  'sign',
  'min',
  'max',
  'clamp',
  'saturate',
  'step',
  'transpose',
  'any',
  'all',
  'select',
  'f32',
  'i32',
  'u32',
  '__fround',
  '__f64Hi',
  '__f64Lo',
  '__f64FromWords',
  '__f64ToI32',
  'pack2x16float',
  'unpack2x16float',
  'absU',
  'dotI',
  'dotU',
  'dot4U8Packed',
  'dot4I8Packed',
  'pack4xU8',
  'pack4xI8',
  'pack4xU8Clamp',
  'pack4xI8Clamp',
  'unpack4xU8',
  'unpack4xI8',
  'countOneBits',
  '~',
  'reverseBits',
  'countLeadingZeros',
  'countTrailingZeros',
  'firstLeadingBit',
  'firstTrailingBit',
  'extractBits',
  'insertBits',
  'arrayLength',
  'push',
  'pushCount',
  'pushedReadAt',
  'pushedStoreAt',
  'collectionAdd',
  'collectionSet',
  'collectionHas',
  'collectionGet',
  'collectionSize',
  'workgroupBarrier',
  'storageBarrier',
  'textureBarrier',
  'atomicCompareExchangeWeak',
  'workgroupUniformLoad',
]);

export const isGather = (op: string): boolean => op.startsWith('textureGather');

/** What WGSL §15.7.4 allows the result of one operation to be, for a builtin id, a binary
 *  operator or a matrix product (`mat * vec`, `vec * mat`, `mat * mat`) as the IR names it,
 *  computing in `f32`: `{ kind: 'exact' }` when there is one answer and both targets give it,
 *  otherwise the kind and bound {@link determinismReport} would list it with. `undefined` for a
 *  name the table does not know, which the test suite turns into a failure for every id the
 *  compiler can emit, so the answer is never `undefined` for a real one.
 *
 *  Exported from `typeshade`.
 */
export function accuracyOf(op: string): DeterminismAccuracy | undefined {
  const row = F32_ACCURACY[op] ?? MATRIX_PRODUCT[op];
  if (row !== undefined) return row;
  if (op.startsWith('textureSample')) return FILTERED;
  if (isGather(op)) return GATHERED;
  if (op.startsWith('bitcast')) return BITCAST_EXACT;
  if (EXACT_PREFIXES.some((p) => op.startsWith(p))) return EXACT;
  return EXACT_OPS.has(op) ? EXACT : undefined;
}
