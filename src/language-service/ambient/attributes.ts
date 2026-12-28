import { WGSL_BUILTIN_NAMES as SOT_WGSL_BUILTIN_NAMES } from '../../core/sot.js';
import { ATTRIBUTE_NAMES as COMPILER_ATTRIBUTE_NAMES } from '../../compiler/ts/builtin-check.js';
import {
  HOST_DECORATORS_DTS,
  INPUT_DECORATORS_DTS,
  STAGE_DECORATORS_DTS,
} from './attribute-decorators.js';
import { builtinTypeDts, LOCATION_TYPE_DTS } from './attribute-types.js';

/** WGSL builtin ids `@builtin(...)` accepts — `core/sot.ts`'s own runtime array (the compiler
 * front end's `@builtin(...)` allow-list check reads the same one), re-exported here as a
 * completion/hover data source too — see `completions.ts`. */
export const WGSL_BUILTIN_NAMES: readonly string[] = SOT_WGSL_BUILTIN_NAMES;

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

export const ATTRIBUTES_DTS = `${INPUT_DECORATORS_DTS}
${builtinTypeDts(WGSL_BUILTIN_NAMES)}
${LOCATION_TYPE_DTS}
${STAGE_DECORATORS_DTS}
${HOST_DECORATORS_DTS}

`;
