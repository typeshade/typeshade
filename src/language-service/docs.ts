import { ATTRIBUTE_NAMES as COMPILER_ATTRIBUTE_NAMES } from '../compiler/ts/builtin-check.js';
import { WGSL_BUILTIN_NAMES as SOT_WGSL_BUILTIN_NAMES } from '../core/sot.js';
import { FUNCTION_DOCS } from './docs/function-docs.js';
import { ENGLISH } from './docs/text/en/index.js';
import { TYPE_DOCS } from './docs/type-docs.js';

export { FUNCTION_DOCS, TYPE_DOCS };

// Why: re-exported so `ambient.ts` can import them from `docs.ts` without an import cycle.
export const ATTRIBUTE_NAMES = COMPILER_ATTRIBUTE_NAMES;
export const WGSL_BUILTIN_NAMES = SOT_WGSL_BUILTIN_NAMES;

/** One Markdown sentence per attribute name in `ATTRIBUTE_NAMES`. */
export const ATTRIBUTE_DOCS: Readonly<Record<string, string>> = ENGLISH.attributes;

export const ATTRIBUTE_TYPE_DOCS: Readonly<Record<string, string>> = ENGLISH.attributeTypes;

/** One Markdown sentence per `@builtin(...)` id in `WGSL_BUILTIN_NAMES`. */
export const BUILTIN_DOCS: Readonly<Record<string, string>> = ENGLISH.builtinValues;

/** One Markdown sentence per language constant: `TAU`, the one mathematical constant that neither
 * ECMAScript nor WGSL has (change 0112), and `discard`. Shared by `hover.ts` and `completions.ts`. */
export const CONSTANT_DOCS: Readonly<Record<string, string>> = ENGLISH.constants;

/** Documentation for `Math` object members: functions aliasing free functions (fround, random),
 * the ones the compiler expands where WGSL has no builtin (log10, log1p, expm1, cbrt, hypot), and
 * readonly constants (E, LN10, LN2, LOG10E, LOG2E, PI, SQRT1_2, SQRT2). One row per member of
 * `MathObject`, which `docs.test.ts` holds it to. */
export const MATH_MEMBER_DOCS: Readonly<Record<string, string>> = ENGLISH.mathMembers;

export const DOCUMENTED_TYPE_NAMES: readonly string[] = Object.keys(TYPE_DOCS);
export const DOCUMENTED_ATTRIBUTE_NAMES: readonly string[] = ATTRIBUTE_NAMES;
export const DOCUMENTED_BUILTIN_NAMES: readonly string[] = WGSL_BUILTIN_NAMES;
export const DOCUMENTED_FUNCTION_NAMES = Object.keys(FUNCTION_DOCS);
export const DOCUMENTED_CONSTANT_NAMES = Object.keys(CONSTANT_DOCS);
export const DOCUMENTED_MATH_MEMBER_NAMES = Object.keys(MATH_MEMBER_DOCS);
