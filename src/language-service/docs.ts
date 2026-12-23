import { docOf } from './docs/doc-of.js';
import { ATTRIBUTE_NAMES as COMPILER_ATTRIBUTE_NAMES } from '../compiler/ts/builtin-check.js';
import { WGSL_BUILTIN_NAMES as SOT_WGSL_BUILTIN_NAMES } from '../core/sot.js';
import { FUNCTION_DOCS } from './docs/function-docs.js';
import { TYPE_DOCS } from './docs/type-docs.js';

export { FUNCTION_DOCS, TYPE_DOCS };

// Why: re-exported so `ambient.ts` can import them from `docs.ts` without an import cycle.
export const ATTRIBUTE_NAMES = COMPILER_ATTRIBUTE_NAMES;
export const WGSL_BUILTIN_NAMES = SOT_WGSL_BUILTIN_NAMES;

/** One Markdown sentence per attribute name in `ATTRIBUTE_NAMES`. */
export const ATTRIBUTE_DOCS: Readonly<Record<string, string>> = {
  vertex:
    "Marks the pipeline's vertex-stage entry point, on the function declaration: `@vertex export function vs(…) { … }`. The entry takes the function's name.",
  fragment:
    "Marks the pipeline's fragment-stage entry point, on the function declaration: `@fragment export function fs(…) { … }`. The entry takes the function's name.",
  compute:
    'Marks a compute-stage entry point with its workgroup size, one to three extents, on the function declaration: `@compute([64]) export function main(…) { … }`. A bare `@compute` takes 64.',
  workgroup_size:
    'Optionally states the workgroup size of each loop that does not reduce in a kernel function, an exported function that takes an array with no size or a 2D storage texture, as one extent: `@workgroup_size([128]) export function scale(xs: array<f32>) { … }`. Without it the compiler chooses the size, and a loop that reduces runs at 256 whatever is written. An entry takes its size as `@compute([128])`.',
  builtin:
    'The decorated form of `builtin<N>`, a WebGPU builtin value: `i: builtin<"vertex_index">` for `@builtin("vertex_index") i: u32`.',
  location:
    'The decorated form of `location<I, T>`, a numeric shader IO location: `uv: location<0, vec2>` for `@location(0) uv: vec2`.',
  interpolate:
    'The decorated form of the `interpolate` option, `location<0, u32, { interpolate: "flat" }>`, or a type and a sampling as `{ interpolate: ["linear", "centroid"] }`. An integer varying takes `flat` automatically. `"linear"` and the `"sample"` position are not supported yet by the GLSL backend (Rule 10.3; GLSL ES 3.00 has `smooth`, `flat` and `centroid` only), so they fail the module closed there.',
  invariant:
    'The decorated form of the `invariant` option, `builtin<"position", { invariant: true }>`: WGSL\'s promise that this position is computed the same way in two pipelines, so a depth pre-pass matches the shading pass. Emits `invariant gl_Position;` on GLSL ES 3.00.',
  blend_src:
    'The decorated form of the `blend_src` option, `location<0, vec4, { blend_src: 0 }>` beside `{ blend_src: 1 }`: which of the two colours a dual-source blend mixes this fragment output is. Derives the `dualSourceBlending` capability; the GLSL lowering of a second source is not supported yet (Rule 10.3), so a module using it fails closed there.',
};

export const ATTRIBUTE_TYPE_DOCS: Readonly<Record<string, string>> = {
  builtin:
    'A WebGPU builtin value, of the type WGSL gives it: `i: builtin<"vertex_index">` on an entry parameter is a `u32`, `pos: builtin<"position">` on an entry IO field a `vec4`. An option is the second argument: `builtin<"position", { invariant: true }>`. `clip_distances` is the one name that writes its type, `builtin<"clip_distances", array<f32, 4>>`. A written type that WGSL fixes, `builtin<"vertex_index", u32>`, is the migration form: the compiler warns on it (TS8028), and `tshc migrate` rewrites it.',
  location:
    'A shader IO location of type `T`, at the number written: `uv: location<0, vec2>`. An input or output that writes none, `uv: vec2`, takes its location from the compiler; write `location<n, T>` to fix the number or to carry an option. Options: `{ interpolate: "flat" }` or `{ interpolate: ["linear", "centroid"] }`, and `{ blend_src: 0 | 1 }` on a field of a dual-source fragment output struct.',
};

/** One Markdown sentence per `@builtin(...)` id in `WGSL_BUILTIN_NAMES`. */
export const BUILTIN_DOCS: Readonly<Record<string, string>> = {
  vertex_index: 'The index of the current vertex within its draw call.',
  instance_index: 'The index of the current instance within its draw call.',
  position:
    "The vertex's clip-space position (vertex output) or the fragment's window-space position (fragment input).",
  front_facing: 'Whether the current fragment belongs to a front-facing primitive.',
  frag_depth: "Overrides the fragment's depth value.",
  sample_index: 'The index of the sample currently being processed, under multisampling.',
  sample_mask: 'The set of samples covered by the current fragment invocation.',
  primitive_index:
    'The index of the primitive the current fragment belongs to. Needs `enable primitive_index;`, which the use derives.',
  local_invocation_id: "The current invocation's id within its workgroup, as a 3-component vector.",
  local_invocation_index: "The current invocation's flattened index within its workgroup.",
  global_invocation_id: "The current invocation's id across the entire compute dispatch.",
  workgroup_id: "The id of the current invocation's workgroup within the dispatch.",
  num_workgroups: 'The number of workgroups dispatched, as given to the dispatch call.',
  subgroup_invocation_id: "The current invocation's index within its subgroup.",
  subgroup_size: 'The number of invocations in the current subgroup.',
  subgroup_id:
    "The current subgroup's index within its workgroup. Compute stage only; on the CPU oracle and on WebGL2 a subgroup is one invocation, so it is the local invocation index.",
  num_subgroups:
    'The number of subgroups in the current workgroup. Compute stage only; on the CPU oracle and on WebGL2 a subgroup is one invocation, so it is the workgroup size.',
  clip_distances:
    "Per-vertex clip distances against the pipeline's enabled user clip planes: a vertex output of `array<f32, N>` with N from 1 to 8. Needs `enable clip_distances;`, which the use derives.",
};

/** One Markdown sentence per language constant: `TAU`, the one mathematical constant that neither
 * ECMAScript nor WGSL has (change 0112), and `discard`. Shared by `hover.ts` and `completions.ts`. */
export const CONSTANT_DOCS: Readonly<Record<string, string>> = {
  discard:
    'Discards the current fragment, so nothing is written for it. Allowed in a fragment entry and in a helper that only fragment entries reach; compiles to `discard;` on both targets.',
  TAU: 'The mathematical constant 2π (tau), inlined as a compile-time `f32` literal (approximately 6.28318). Defined as 2 times `Math.PI`.',
};

function scalarDoc(doc: string): string {
  return doc
    .replace(/,? componentwise over vectors/, '')
    .replace('scalar/vector operands', 'scalar operands');
}

/** Documentation for `Math` object members: functions aliasing free functions (fround, random),
 * the ones the compiler expands where WGSL has no builtin (log10, log1p, expm1, cbrt, hypot), and
 * readonly constants (E, LN10, LN2, LOG10E, LOG2E, PI, SQRT1_2, SQRT2). One row per member of
 * `MathObject`, which `docs.test.ts` holds it to. */
export const MATH_MEMBER_DOCS: Readonly<Record<string, string>> = {
  fround: docOf(FUNCTION_DOCS, 'f32'),
  random:
    'Not a GPU builtin: a call with no seed does not compile, because a shader has no random source. Write `random(seed)` with an `f32`, `vec2` or `vec3` seed for a deterministic hash in the range [0, 1].',
  abs: scalarDoc(docOf(FUNCTION_DOCS, 'abs')),
  acos: scalarDoc(docOf(FUNCTION_DOCS, 'acos')),
  acosh: scalarDoc(docOf(FUNCTION_DOCS, 'acosh')),
  asin: scalarDoc(docOf(FUNCTION_DOCS, 'asin')),
  asinh: scalarDoc(docOf(FUNCTION_DOCS, 'asinh')),
  atan: scalarDoc(docOf(FUNCTION_DOCS, 'atan')),
  atanh: scalarDoc(docOf(FUNCTION_DOCS, 'atanh')),
  atan2: docOf(FUNCTION_DOCS, 'atan2'),
  cbrt: 'Returns the cube root of `x`, for `f32` and `f64` scalars only. An `f32` is computed as `sign(x) * pow(abs(x), 1/3)`. As for ECMAScript `Math.cbrt`, a negative `x` gives a negative root: `Math.cbrt(-8.)` is -2.',
  ceil: scalarDoc(docOf(FUNCTION_DOCS, 'ceil')),
  cos: scalarDoc(docOf(FUNCTION_DOCS, 'cos')),
  cosh: scalarDoc(docOf(FUNCTION_DOCS, 'cosh')),
  exp: scalarDoc(docOf(FUNCTION_DOCS, 'exp')),
  expm1:
    'Returns e raised to the power of `x` minus 1, for `f32` and `f64` scalars only. An `f32` is computed as `exp(x) - 1`.',
  floor: scalarDoc(docOf(FUNCTION_DOCS, 'floor')),
  hypot:
    'Returns the Euclidean length of the vector with the components `a`, `b` and, where given, `c`, computed via `length`, for `f32` and `f64` scalars only.',
  log: scalarDoc(docOf(FUNCTION_DOCS, 'log')),
  log10:
    'Returns the base-10 logarithm of `x` (log(x) times `Math.LOG10E`), for `f32` and `f64` scalars only.',
  log1p:
    'Returns the natural logarithm of (1 plus `x`), for `f32` and `f64` scalars only. An `f32` is computed as `log(x + 1)`.',
  log2: scalarDoc(docOf(FUNCTION_DOCS, 'log2')),
  max: scalarDoc(docOf(FUNCTION_DOCS, 'max')),
  min: scalarDoc(docOf(FUNCTION_DOCS, 'min')),
  pow: "Returns `base` raised to the power of `exponent`; `base ** exponent` is the same operation. The GPU result is undefined when `base` is negative, when `base` is 1 and `exponent` is infinite, and when `base` is infinite and `exponent` is 0, and on GLSL ES 3.00 also when `base` is 0 and `exponent` is 0 or less. The CPU oracle gives JavaScript's special values (`Math.pow(-2., 3.)` is -8 and `Math.pow(-2., 0.5)` is NaN); a finite result is the compiler's own libm's, the same on every engine, and may differ from an engine's `Math.pow` in the last bit.",
  round: scalarDoc(docOf(FUNCTION_DOCS, 'round')),
  sign: scalarDoc(docOf(FUNCTION_DOCS, 'sign')),
  sin: scalarDoc(docOf(FUNCTION_DOCS, 'sin')),
  sinh: scalarDoc(docOf(FUNCTION_DOCS, 'sinh')),
  sqrt: scalarDoc(docOf(FUNCTION_DOCS, 'sqrt')),
  tan: scalarDoc(docOf(FUNCTION_DOCS, 'tan')),
  tanh: scalarDoc(docOf(FUNCTION_DOCS, 'tanh')),
  trunc: scalarDoc(docOf(FUNCTION_DOCS, 'trunc')),
  E: "The mathematical constant e, inlined as a compile-time `f32` literal (approximately 2.71828). The value matches JavaScript's `Math.E`.",
  LN10: "The natural logarithm of 10, inlined as a compile-time `f32` literal (approximately 2.30259). The value matches JavaScript's `Math.LN10`.",
  LN2: "The natural logarithm of 2, inlined as a compile-time `f32` literal (approximately 0.69315). The value matches JavaScript's `Math.LN2`.",
  LOG10E:
    "The base-10 logarithm of e, inlined as a compile-time `f32` literal (approximately 0.43429). The value matches JavaScript's `Math.LOG10E`.",
  LOG2E:
    "The base-2 logarithm of e, inlined as a compile-time `f32` literal (approximately 1.44270). The value matches JavaScript's `Math.LOG2E`.",
  PI: "The mathematical constant π, inlined as a compile-time `f32` literal (approximately 3.14159). The value matches JavaScript's `Math.PI`.",
  SQRT1_2:
    "The square root of 1/2, inlined as a compile-time `f32` literal (approximately 0.70711). The value matches JavaScript's `Math.SQRT1_2`.",
  SQRT2:
    "The square root of 2, inlined as a compile-time `f32` literal (approximately 1.41421). The value matches JavaScript's `Math.SQRT2`.",
};

export const DOCUMENTED_TYPE_NAMES: readonly string[] = Object.keys(TYPE_DOCS);
export const DOCUMENTED_ATTRIBUTE_NAMES: readonly string[] = ATTRIBUTE_NAMES;
export const DOCUMENTED_BUILTIN_NAMES: readonly string[] = WGSL_BUILTIN_NAMES;
export const DOCUMENTED_FUNCTION_NAMES = Object.keys(FUNCTION_DOCS);
export const DOCUMENTED_CONSTANT_NAMES = Object.keys(CONSTANT_DOCS);
export const DOCUMENTED_MATH_MEMBER_NAMES = Object.keys(MATH_MEMBER_DOCS);
