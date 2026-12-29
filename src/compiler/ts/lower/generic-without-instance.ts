import type { CallExpression, SourceFile } from 'typescript/ast';
import { TS_CODES } from '../codes.js';
import { fileFunctionsOf, type LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { pushDiag } from './push-diag.js';

export function refuseWithoutInstance(
  node: CallExpression,
  emitted: string,
  shown: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): undefined {
  if (fileFunctionsOf(scope.calleeTable()).instantiate === undefined) return undefined;
  if (diagnostics.some((d) => d.category === 'error') || scope.declarationRefused(emitted)) {
    return undefined;
  }
  const message = `"${shown}" is not a function that can be called here.`;
  pushDiag(diagnostics, sourceFile, node.expression, message, TS_CODES.UNKNOWN_FN);
  return undefined;
}
