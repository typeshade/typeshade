// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { Expression } from 'typescript/ast';
import { isNumericLiteral, isPrefixUnaryExpression } from 'typescript/ast/is';
import { isIntegerWritten } from '../integer-written.js';
import { skipParens } from '../lower/expression/parentheses.js';

export type Written = 'float' | 'integer' | undefined;

export function writtenNumber(node: Expression): Written {
  const x = skipParens(node);
  const inner =
    isPrefixUnaryExpression(x) &&
    (x.operator === SyntaxKind.MinusToken || x.operator === SyntaxKind.PlusToken)
      ? skipParens(x.operand)
      : x;
  if (!isNumericLiteral(inner)) return undefined;
  return isIntegerWritten(inner) ? 'integer' : 'float';
}
