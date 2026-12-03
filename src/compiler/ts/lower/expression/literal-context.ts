import type ts from 'typescript';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import { keysOf } from '../../key-types.js';
import { literalMemberOf, unionOf } from '../../union/coerce.js';
import { placeOf } from '../place-of.js';
import { pushDiag } from '../push-diag.js';
import { isNumberLiteral, keyMismatchSentence } from './key-operands.js';
import { skipParens } from './parentheses.js';

type Lower = (
  node: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual?: ShaderType,
) => Expr | undefined;

export function lowerLiteralForContext(
  node: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual: ShaderType | undefined,
  lower: Lower,
): Expr | undefined | 'none' {
  if (keysOf(contextual) !== undefined && isNumberLiteral(skipParens(node))) {
    pushDiag(
      diagnostics,
      sourceFile,
      placeOf(node),
      keyMismatchSentence(node.getText(sourceFile), contextual!, undefined),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const member = literalMemberOf(contextual, skipParens(node));
  if (member === undefined) return 'none';
  const lowered = lower(node, sourceFile, scope, diagnostics, member);
  return lowered === undefined
    ? undefined
    : unionOf(contextual!, lowered, (n) => scope.structByName(n));
}
