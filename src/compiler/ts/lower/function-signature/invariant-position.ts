import ts from 'typescript';
import { attributeArgumentsOf, isAttributeType } from '../../attribute-types.js';
import { hasInvariantDecorator } from '../../builtin-check.js';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { INVARIANT_SENTENCE } from '../../structs/io-place-messages.js';
import { isInvariantTrue } from '../../invariant-value.js';
import { refuseOptionValues } from '../../option-values.js';
import { pushDiag } from '../push-diag.js';

function writesTypedInvariant(parameter: ts.ParameterDeclaration): boolean {
  let at = parameter.type;
  while (isAttributeType(at)) {
    const { value, options } = attributeArgumentsOf(at);
    if (isInvariantTrue(options)) return true;
    at = value;
  }
  return false;
}

export function invariantPositionAttr(
  parameter: ts.ParameterDeclaration,
  builtin: string | undefined,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  diagnosticsBefore: number,
): string | undefined {
  if (refuseOptionValues(parameter.type, sourceFile, diagnostics).any) return undefined;
  const written =
    writesTypedInvariant(parameter) || hasInvariantDecorator(ts.getDecorators(parameter) ?? []);
  if (!written) return undefined;
  if (builtin === 'position') return '@invariant @builtin(position)';
  if (diagnostics.slice(diagnosticsBefore).every((d) => d.category !== 'error')) {
    pushDiag(diagnostics, sourceFile, parameter, INVARIANT_SENTENCE, TS_CODES.STRUCT_FIELD);
  }
  return undefined;
}
