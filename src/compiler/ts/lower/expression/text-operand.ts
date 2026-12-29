// Implements: Rule 12.4 (docs/language-design.md; traced in reqs/).
import type { Expression, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isIdentifier,
  isParenthesizedExpression,
} from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { unknownNameAlreadyReported } from '../../refused-names.js';
import { isEqualityOperator } from './operators.js';

function readBeside(at: Expression): Expression | undefined {
  const user = at.parent;
  if (isBinaryExpression(user) && isEqualityOperator(user.operatorToken.kind)) {
    return user.left === at ? user.right : user.left;
  }
  if (!isCallExpression(user) || user.expression === at) return undefined;
  let callee = user.expression;
  while (isCallExpression(callee) || isParenthesizedExpression(callee)) callee = callee.expression;
  return callee;
}

export function usedWithRefused(
  text: Expression,
  sourceFile: SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
): boolean {
  let at = text;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  const other = readBeside(at);
  if (other === undefined) return false;
  const name = isIdentifier(other) ? other.text : '';
  return unknownNameAlreadyReported(other, name, sourceFile, diagnostics);
}
