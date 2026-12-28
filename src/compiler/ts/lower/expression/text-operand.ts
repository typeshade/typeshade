// Implements: Rule 12.4 (docs/language-design.md; traced in reqs/).
import type { Expression, SourceFile } from 'typescript/ast';
import { isBinaryExpression, isIdentifier, isParenthesizedExpression } from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { unknownNameAlreadyReported } from '../../refused-names.js';
import { isEqualityOperator } from './operators.js';

export function comparedWithRefused(
  text: Expression,
  sourceFile: SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
): boolean {
  let at = text;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  const compare = at.parent;
  if (!isBinaryExpression(compare) || !isEqualityOperator(compare.operatorToken.kind)) return false;
  const other = compare.left === at ? compare.right : compare.left;
  const name = isIdentifier(other) ? other.text : '';
  return unknownNameAlreadyReported(other, name, sourceFile, diagnostics);
}
