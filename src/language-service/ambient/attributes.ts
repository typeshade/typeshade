import { docOf } from '../docs/doc-of.js';
import {
  WGSL_BUILTIN_NAMES as SOT_WGSL_BUILTIN_NAMES,
  WGSL_BUILTIN_TYPES as SOT_WGSL_BUILTIN_TYPES,
} from '../../core/sot.js';
import { authorTypeText } from '../../compiler/ts/context.js';
import { ATTRIBUTE_NAMES as COMPILER_ATTRIBUTE_NAMES } from '../../compiler/ts/builtin-check.js';
import { ATTRIBUTE_DOCS, ATTRIBUTE_TYPE_DOCS } from '../docs.js';
import { renderJSDoc } from './type-docs.js';

/** WGSL builtin ids `@builtin(...)` accepts — `core/sot.ts`'s own runtime array (the compiler
 * front end's `@builtin(...)` allow-list check reads the same one), re-exported here as a
 * completion/hover data source too — see `completions.ts`. */
export const WGSL_BUILTIN_NAMES: readonly string[] = SOT_WGSL_BUILTIN_NAMES;

const BUILTIN_VALUE_TYPE: string =
  '(' +
  Object.entries(SOT_WGSL_BUILTIN_TYPES)
    .map(([name, type]) => `N extends '${name}' ? ${authorTypeText(type)} : `)
    .join('') +
  'never)';

/**
 * The attribute names the compiler parses as decorators, per `lower/function.ts`'s
 * `parseStage`/`builtinDecoratorArg`/`numberDecorator` and `structs.ts`'s field decorators.
 * `align`/`size`/`ignore` are NOT included: `structs.ts` only ever *rejects* `@align`
 * (`"@align on a field is not applied"`) and neither the struct nor the function lowering
 * recognizes `size` or `ignore` at all. `interpolate`, `invariant` and `blend_src` joined
 * the list in §53, where the struct collector gained real readers for all three. See the
 * phase report for the original deviation from the design doc's speculative list.
 * Re-exported from `compiler/ts/builtin-check.ts`
 * rather than retyped here, the same way `WGSL_BUILTIN_NAMES` below re-exports `core/sot.ts`'s
 * array: that module also uses this exact list to flag a misspelled attribute (`checkAttributeName`),
 * so the language service and the compiler's own diagnostics can never name two different
 * vocabularies.
 */
export const ATTRIBUTE_NAMES: readonly string[] = COMPILER_ATTRIBUTE_NAMES;

export const ATTRIBUTES_DTS = `${renderJSDoc(docOf(ATTRIBUTE_DOCS, 'builtin'))}
declare function builtin(name: string): (target: unknown, context?: unknown) => void
${renderJSDoc(docOf(ATTRIBUTE_DOCS, 'location'))}
declare function location(n: number): (target: unknown, context?: unknown) => void
${renderJSDoc(docOf(ATTRIBUTE_DOCS, 'interpolate'))}
declare function interpolate(type: string, sampling?: string): (target: unknown, context?: unknown) => void
${renderJSDoc(docOf(ATTRIBUTE_DOCS, 'invariant'))}
declare function invariant(target: unknown, context?: unknown): void
${renderJSDoc(docOf(ATTRIBUTE_DOCS, 'blend_src'))}
declare function blend_src(n: number): (target: unknown, context?: unknown) => void
${renderJSDoc(docOf(ATTRIBUTE_TYPE_DOCS, 'builtin'))}
type builtin<N extends ${WGSL_BUILTIN_NAMES.map((n) => `'${n}'`).join(' | ')}, T = ${BUILTIN_VALUE_TYPE}, O extends { readonly invariant?: boolean; readonly interpolate?: unknown; readonly blend_src?: unknown } = {}> = T extends boolean ? T : T extends { readonly invariant?: boolean; readonly interpolate?: unknown; readonly blend_src?: unknown } ? ${BUILTIN_VALUE_TYPE} : [keyof T & (typeof vecTag | typeof vec64Tag | typeof arrayTag | typeof matTag | typeof textureTag | typeof storageTextureTag | typeof depthTextureTag | typeof samplerTag | typeof samplerComparisonTag | typeof atomicTag)] extends [never] ? (T extends (...args: never[]) => unknown ? T : T extends number ? T : T extends object ? ${BUILTIN_VALUE_TYPE} : T) : T
${renderJSDoc(docOf(ATTRIBUTE_TYPE_DOCS, 'location'))}
type location<I extends number, T, O extends { readonly invariant?: boolean; readonly interpolate?: 'perspective' | 'linear' | 'flat' | readonly [type: 'perspective' | 'linear' | 'flat', sampling: 'center' | 'centroid' | 'sample' | 'first' | 'either']; readonly blend_src?: 0 | 1 } = {}> = T
${renderJSDoc(docOf(ATTRIBUTE_DOCS, 'vertex'))}
declare function vertex(target: Function, context?: unknown): void
${renderJSDoc(docOf(ATTRIBUTE_DOCS, 'fragment'))}
declare function fragment(target: Function, context?: unknown): void
${renderJSDoc(docOf(ATTRIBUTE_DOCS, 'compute'))}
declare function compute(workgroupSize: readonly number[]): (target: Function, context?: unknown) => void
${renderJSDoc(docOf(ATTRIBUTE_DOCS, 'compute'))}
declare function compute(target: Function, context?: unknown): void
${renderJSDoc(docOf(ATTRIBUTE_DOCS, 'workgroup_size'))}
declare function workgroup_size(size: readonly [x: number]): (target: Function, context?: unknown) => void

`;
