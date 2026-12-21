import type { ParameterDeclaration, SourceFile } from 'typescript/ast';
import { isDecorator } from 'typescript/ast/is';
import { attributeArgumentsOf, attributeChainOf } from '../../attribute-types.js';
import { hasInvariantDecorator } from '../../builtin-check.js';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { INVARIANT_SENTENCE } from '../../structs/io-place-messages.js';
import { isInvariantTrue } from '../../invariant-value.js';
import { refuseOptionValues } from '../../option-values.js';
import { pushDiag } from '../push-diag.js';

function writesTypedInvariant(parameter: ParameterDeclaration): boolean {
  return attributeChainOf(parameter.type).some((at) =>
    isInvariantTrue(attributeArgumentsOf(at).options),
  );
}

export function invariantPositionAttr(
  parameter: ParameterDeclaration,
  builtin: string | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  diagnosticsBefore: number,
): string | undefined {
  if (refuseOptionValues(parameter.type, sourceFile, diagnostics).any) return undefined;
  const written =
    writesTypedInvariant(parameter) ||
    hasInvariantDecorator(parameter.modifiers?.filter(isDecorator) ?? []);
  if (!written) return undefined;
  if (builtin === 'position') return '@invariant @builtin(position)';
  if (diagnostics.slice(diagnosticsBefore).every((d) => d.category !== 'error')) {
    pushDiag(diagnostics, sourceFile, parameter, INVARIANT_SENTENCE, TS_CODES.STRUCT_FIELD);
  }
  return undefined;
}
