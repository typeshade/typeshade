import { docOf } from '../docs/doc-of.js';
import { FUNCTION_DOCS, CONSTANT_DOCS } from '../docs.js';
import { renderJSDoc } from './type-docs.js';

const SELECT_ARM = [
  'T extends (...args: never[]) => unknown',
  '    ? never',
  '    : [',
  '          keyof T &',
  '            (',
  '              | typeof textureTag',
  '              | typeof storageTextureTag',
  '              | typeof depthTextureTag',
  '              | typeof samplerTag',
  '              | typeof samplerComparisonTag',
  '            ),',
  '        ] extends [never]',
  '      ? (',
  '          [T] extends [never]',
  '            ? false',
  '            : T extends { readonly length: infer L }',
  '              ? typeof arrayTag extends keyof T',
  '                ? number extends L',
  '                  ? true',
  '                  : false',
  '                : false',
  '              : false',
  '        ) extends true',
  '        ? never',
  '        : true extends {',
  '              [K in keyof T]: [T[K]] extends [never]',
  '                ? false',
  '                : T[K] extends { readonly length: infer L }',
  '                  ? typeof arrayTag extends keyof T[K]',
  '                    ? number extends L',
  '                      ? true',
  '                      : false',
  '                    : false',
  '                  : false',
  '            }[keyof T]',
  '          ? never',
  '          : T',
  '      : never',
].join('\n');

export const HAND_SPELLINGS_DTS = `// ── Spellings whose shape the generated tables above cannot express (#8 A6) ──
// Each of these IS accepted by the compiler and documented in §10 of the surface document;
// without a declaration here the editor red-squiggles valid source, which is the false
// POSITIVE §6 forbids. They are written by hand because the generators derive a signature
// from an arity alone: \`select\`'s third argument is a bool, \`atan\` has two arities, \`bool\`
// takes a bool as well as a number, and \`discard\` is a statement, not a call.
${renderJSDoc(docOf(FUNCTION_DOCS, 'select'))}
declare function select<T extends Numeric | bool | BoolVec | Vec64Any | f64>(
  falseValue: T,
  trueValue: T,
  cond: bool | BoolVec,
): T
${renderJSDoc(docOf(FUNCTION_DOCS, 'select'))}
declare function select<T>(
  falseValue: ${SELECT_ARM},
  trueValue: ${SELECT_ARM},
  cond: bool,
): T
${renderJSDoc(docOf(FUNCTION_DOCS, 'structuredClone'))}
declare function structuredClone<T>(value: T): T
${renderJSDoc(docOf(FUNCTION_DOCS, 'any'))}
declare function any(v: bool | BoolVec): bool
${renderJSDoc(docOf(FUNCTION_DOCS, 'all'))}
declare function all(v: bool | BoolVec): bool
${renderJSDoc(docOf(FUNCTION_DOCS, 'zip'))}
declare function zip<A, B, R, N extends number>(
  xs: array<A, N>,
  ys: array<B, N>,
  f: (a: A, b: B) => R,
): array<R, N>
${renderJSDoc(docOf(FUNCTION_DOCS, 'min'))}
declare function min<T extends Numeric>(xs: array<T>): T
${renderJSDoc(docOf(FUNCTION_DOCS, 'max'))}
declare function max<T extends Numeric>(xs: array<T>): T
${renderJSDoc(docOf(FUNCTION_DOCS, 'atan2'))}
declare function atan<T extends Numeric>(y: T, x: T): T
${renderJSDoc(docOf(FUNCTION_DOCS, 'bool'))}
declare function bool(value: number | bool): bool
${renderJSDoc(docOf(CONSTANT_DOCS, 'discard'))}
declare const discard: void

`;
