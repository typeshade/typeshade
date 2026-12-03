import ts from 'typescript';
import { isIntegerWritten } from '../integer-written.js';
import { skipParens } from '../lower/expression/parentheses.js';

export type Written = 'float' | 'integer' | undefined;

export function writtenNumber(node: ts.Expression): Written {
  const x = skipParens(node);
  const inner =
    ts.isPrefixUnaryExpression(x) &&
    (x.operator === ts.SyntaxKind.MinusToken || x.operator === ts.SyntaxKind.PlusToken)
      ? skipParens(x.operand)
      : x;
  if (!ts.isNumericLiteral(inner)) return undefined;
  return isIntegerWritten(inner) ? 'integer' : 'float';
}
