import type { Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import { keysOf } from '../../key-types.js';
import { absentLiteral } from '../../optional/syntax.js';
import { absentUnion, literalMemberOf, unionOf } from '../../union/coerce.js';
import { retargetIntLitCtx } from '../../lit-coerce.js';
import { placeOf } from '../place-of.js';
import { pushDiag } from '../push-diag.js';
import { isNumberLiteral, keyMismatchSentence } from './key-operands.js';
import { skipParens } from './parentheses.js';

type Lower = (
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual?: ShaderType,
) => Expr | undefined;

export function lowerLiteralForContext(
  node: Expression,
  sourceFile: SourceFile,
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
  const absent = absentLiteral(node);
  if (absent !== undefined && contextual !== undefined) {
    const held = absentUnion(contextual, absent === 1 ? 'undefined' : 'null', (n) =>
      scope.structByName(n),
    );
    if (held !== undefined) return held;
  }
  const member = literalMemberOf(contextual, skipParens(node));
  if (member === undefined) return 'none';
  const lowered = lower(node, sourceFile, scope, diagnostics, member);
  return lowered === undefined
    ? undefined
    : unionOf(contextual!, retargetIntLitCtx(lowered, node, member), (n) => scope.structByName(n));
}
