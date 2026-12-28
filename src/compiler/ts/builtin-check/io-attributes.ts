import type { SourceFile, StringLiteralLikeNode } from 'typescript/ast';
import {
  isNoSubstitutionTemplateLiteral,
  isNumericLiteral,
  isStringLiteral,
} from 'typescript/ast/is';
import {
  attributeCallArgumentsOf,
  attributeNameOf,
  attributeSiteOf,
  type Attribute,
} from '../attribute.js';
import { MAX_LOCATION, locationRefusal } from '../attribute-types.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';

export function readIoAttributes(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  attributes: readonly Attribute[],
): {
  readonly builtin?: { readonly name: string; readonly argNode: StringLiteralLikeNode } | undefined;
  readonly location?: number | undefined;
  readonly invalid: boolean;
} {
  let builtin: { name: string; argNode: StringLiteralLikeNode } | undefined;
  let location: number | undefined;
  let invalid = false;
  for (const d of attributes) {
    const name = attributeNameOf(d);
    if (name !== 'builtin' && name !== 'location') continue;
    const args = attributeCallArgumentsOf(d) ?? [];
    const arg = args[0];
    if (args.length === 1 && arg !== undefined) {
      if (name === 'builtin' && (isStringLiteral(arg) || isNoSubstitutionTemplateLiteral(arg))) {
        builtin ??= { name: arg.text, argNode: arg };
        continue;
      }
      if (name === 'location' && isNumericLiteral(arg)) {
        const value = Number(arg.text);
        if (Number.isInteger(value) && value >= 0 && value <= MAX_LOCATION) {
          location ??= value;
          continue;
        }
      }
    }
    invalid = true;
    const message =
      name === 'builtin'
        ? '@builtin takes one name as a string: @builtin("position").'
        : locationRefusal(arg);
    const diagnostic = makeDiagnostic(
      sourceFile,
      attributeSiteOf(d),
      message,
      name === 'builtin' ? TS_CODES.BUILTIN_NAME : TS_CODES.ATTRIBUTE_NAME,
    );
    if (
      !diagnostics.some(
        (error) =>
          error.fileName === diagnostic.fileName &&
          error.start === diagnostic.start &&
          error.length === diagnostic.length &&
          error.code === diagnostic.code &&
          error.message === diagnostic.message,
      )
    ) {
      diagnostics.push(diagnostic);
    }
  }
  return { builtin, location, invalid };
}
