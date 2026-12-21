import { ts } from '../../compiler/ts/api/index.js';
import { TS_CODES } from '../../compiler/ts/codes.js';

export const NO_VALUE_SYMBOLS =
  ts.SymbolFlags.Enum | ts.SymbolFlags.Class | ts.SymbolFlags.ValueModule | ts.SymbolFlags.Function;

export const DECORATOR_REFUSALS: ReadonlySet<string> = new Set([
  TS_CODES.BUILTIN_NAME,
  TS_CODES.ATTRIBUTE_NAME,
  TS_CODES.STRUCT_FIELD,
  TS_CODES.CLASS_MEMBER,
  TS_CODES.REFERENCE,
]);

export const METHOD_DECORATOR_REFUSAL: ReadonlySet<string> = new Set([TS_CODES.CLASS_MEMBER]);
