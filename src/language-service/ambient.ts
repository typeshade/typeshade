import { withDeclarationDocs } from './ambient/declaration-docs.js';
import { noticeBlock } from './ambient/notice.js';
import { withGeneratedBuiltins } from './ambient/generated-builtins.js';
import { VECTOR_TYPES_DTS } from './ambient/vector-types.js';
import { CONSOLE_DTS } from './ambient/console.js';
import { MATRIX_TYPES_DTS } from './ambient/matrix-types.js';
import { ARRAY_TYPES_DTS } from './ambient/array-types.js';
import { BINDING_TYPES_DTS } from './ambient/binding-types.js';
import { TEXTURE_TYPES_DTS } from './ambient/texture-types.js';
import { TEXTURE_SAMPLING_DTS } from './ambient/texture-sampling.js';
import { TEXTURE_ACCESS_DTS } from './ambient/texture-access.js';
import { DATA_PACKING_DTS } from './ambient/data-packing.js';
import { CONSTRUCTORS_DTS } from './ambient/constructors.js';
import { MATH_FUNCTIONS_DTS } from './ambient/math-functions.js';
import { HAND_SPELLINGS_DTS } from './ambient/hand-spellings.js';
import { MATH_OBJECT_DTS } from './ambient/math-object.js';
import { ATTRIBUTES_DTS } from './ambient/attributes.js';
import { STANDARD_INTERFACES_DTS } from './ambient/standard-interfaces.js';

export { WGSL_BUILTIN_NAMES, ATTRIBUTE_NAMES } from './ambient/attributes.js';
export { STORAGE_BUFFER_ACCESS } from './ambient/binding-types.js';

export const GPU_BRAND_TAGS: readonly string[] = ['vecTag', 'vec64Tag', 'matTag'];

const HAND_WRITTEN_DTS = [
  VECTOR_TYPES_DTS,
  CONSOLE_DTS,
  MATRIX_TYPES_DTS,
  ARRAY_TYPES_DTS,
  BINDING_TYPES_DTS,
  TEXTURE_TYPES_DTS,
  TEXTURE_SAMPLING_DTS,
  TEXTURE_ACCESS_DTS,
  DATA_PACKING_DTS,
  CONSTRUCTORS_DTS,
  MATH_FUNCTIONS_DTS,
  HAND_SPELLINGS_DTS,
  MATH_OBJECT_DTS,
  ATTRIBUTES_DTS,
  STANDARD_INTERFACES_DTS,
].join('');

/**
 * The ambient library: the declarations above, with every SUPPORTED builtin row of Tint's
 * overload table generated in (`builtin-signatures.ts`, 0017). A name's generated overloads go
 * ahead of the first declaration the text above still has for it, each with the name's
 * documentation, so they are the ones TypeScript tries first. What still follows them by hand is
 * what the table has no row for yet: the `f64` family's overloads (§39), `mix`'s
 * vector-with-scalar-factor forms on the emulated doubles, and the generic fallbacks whose
 * diagnostics the tests pin.
 */
export const SHADE_DTS = `${noticeBlock()}\n${withDeclarationDocs(withGeneratedBuiltins(HAND_WRITTEN_DTS))}`;

/** The text of the file an editor writes and opens for go to definition: the line that turns off
 * the checks of this file, the line that turns off the default library, a comment for its reader,
 * then `SHADE_DTS`. A host passes it as `ambientLib` and writes it at the uri it passes as
 * `ambientLibUri`. */
export const AMBIENT_LIB_FILE_TEXT = `// @ts-nocheck
/// <reference no-default-lib="true"/>
// TypeShade's ambient library: the declarations that a "use typeshade" file sees. The editor
// writes this file to open it at go to definition. Do not edit it: an edit is lost, and the
// compiler does not read the file. If it shows duplicate identifiers, put a tsconfig.json beside
// it with {"compilerOptions":{"noLib":true,"types":[]},"files":["lib.typeshade.d.ts"]}.
${SHADE_DTS}`;
