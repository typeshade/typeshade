export type {
  TypeshadePosition,
  TypeshadeRange,
  TypeshadeTextSpan,
  TypeshadeLocation,
  TypeshadeTextEdit,
  TypeshadeSeverity,
  TypeshadeDiagnostic,
  TypeshadeCompletionKind,
  TypeshadeCompletionItem,
  TypeshadeHover,
  TypeshadeSymbolKind,
  TypeshadeDocumentSymbol,
  TypeshadeSignatureHelp,
  TypeshadeSemanticToken,
  TypeshadeSemanticTokenType,
  TypeshadeSemanticTokenModifier,
  TypeshadeCompiledOutput,
} from './types.js';

export {
  createTypeshadeLanguageService,
  AMBIENT_LIB_URI,
  type TypeshadeLanguageService,
  type TypeshadeLanguageServiceHost,
} from './service.js';

export {
  SHADE_DTS,
  AMBIENT_LIB_FILE_TEXT,
  WGSL_BUILTIN_NAMES,
  ATTRIBUTE_NAMES,
} from './ambient.js';
export {
  TYPE_DOCS,
  ATTRIBUTE_DOCS,
  BUILTIN_DOCS,
  FUNCTION_DOCS,
  CONSTANT_DOCS,
  MATH_MEMBER_DOCS,
} from './docs.js';
export { DocumentSync, type SyncHost } from './document-sync.js';
export { positionAt, offsetAt, rangeForSpan, spanForRange } from './positions.js';
export {
  checkDocuments,
  checkOpenDocument,
  type CheckDocument,
  type CheckOptions,
  type CheckDiagnostic,
  type CheckReport,
} from './check.js';
export {
  FOREIGN_NAMES,
  foreignNameRemedy,
  type ForeignName,
} from '../compiler/ts/foreign-names.js';
export {
  hostFace,
  type HostFace,
  type HostFaceOptions,
  type HostExport,
} from '../compiler/ts/host-face.js';
