import { FUNCTION_DOCS, CONSTANT_DOCS } from '../docs.js';
import { renderJSDoc } from './type-docs.js';

export const HAND_SPELLINGS_DTS = `// ── Spellings whose shape the generated tables above cannot express (#8 A6) ──
// Each of these IS accepted by the compiler and documented in §10 of the surface document;
// without a declaration here the editor red-squiggles valid source, which is the false
// POSITIVE §6 forbids. They are written by hand because the generators derive a signature
// from an arity alone: \`select\`'s third argument is a bool, \`atan\` has two arities, \`bool\`
// takes a bool as well as a number, and \`discard\` is a statement, not a call.
${renderJSDoc(FUNCTION_DOCS.select)}
declare function select<T extends Numeric | bool | BoolVec | Vec64Any | f64>(
  falseValue: T,
  trueValue: T,
  cond: bool | BoolVec,
): T
${renderJSDoc(FUNCTION_DOCS.select)}
declare function select<T>(falseValue: T, trueValue: T, cond: bool): T
${renderJSDoc(FUNCTION_DOCS.structuredClone)}
declare function structuredClone<T>(value: T): T
${renderJSDoc(FUNCTION_DOCS.any)}
declare function any(v: bool | BoolVec): bool
${renderJSDoc(FUNCTION_DOCS.all)}
declare function all(v: bool | BoolVec): bool
${renderJSDoc(FUNCTION_DOCS.zip)}
declare function zip<A, B, R, N extends number>(
  xs: array<A, N>,
  ys: array<B, N>,
  f: (a: A, b: B) => R,
): array<R, N>
${renderJSDoc(FUNCTION_DOCS.min)}
declare function min<T extends Numeric>(xs: array<T>): T
${renderJSDoc(FUNCTION_DOCS.max)}
declare function max<T extends Numeric>(xs: array<T>): T
${renderJSDoc(FUNCTION_DOCS.atan2)}
declare function atan<T extends Numeric>(y: T, x: T): T
${renderJSDoc(FUNCTION_DOCS.bool)}
declare function bool(x: number | bool): bool
${renderJSDoc(CONSTANT_DOCS.discard)}
declare const discard: void

`;
