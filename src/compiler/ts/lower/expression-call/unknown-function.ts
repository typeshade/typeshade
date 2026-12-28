import type { CallExpression, Identifier, SourceFile } from 'typescript/ast';
import { isStringLiteralLikeNode } from 'typescript/ast/is';
import { TS_CODES } from '../../codes.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { unknownNameAlreadyReported } from '../../refused-names.js';
import { stageCallRefusalAt } from '../../stage-call.js';
import { unknownFunctionSentence } from '../../unknown-sentences.js';
import { pushDiag } from '../push-diag.js';
import { isFunctionArgument } from './call-spellings.js';

export function refuseUnknownFunction(
  node: CallExpression,
  callee: Identifier,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (scope.declarationRefused(callee.text)) return;
  const stageCall = stageCallRefusalAt(callee, sourceFile);
  if (stageCall !== undefined) {
    pushDiag(diagnostics, sourceFile, callee, stageCall, TS_CODES.ATTRIBUTE_NAME);
    return;
  }
  if (!unknownNameAlreadyReported(callee, callee.text, sourceFile, diagnostics))
    pushDiag(diagnostics, sourceFile, callee, unknownFunctionSentence(callee), TS_CODES.UNKNOWN_FN);
  for (const arg of node.arguments) {
    if (isFunctionArgument(arg, scope) || isStringLiteralLikeNode(arg)) continue;
    scope.lower.expression(arg, sourceFile, scope, diagnostics);
  }
}
