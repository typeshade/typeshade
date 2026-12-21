import { inferredOfExpr, type InferredValue } from '../../use-inference.js';
import type { Expression } from 'typescript/ast';
import { isIdentifier, isParenthesizedExpression } from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';

export function undecidedTarget(
  left: Expression,
  scope: LoweringScope,
  target?: Expr,
): InferredValue | undefined {
  const inner = isParenthesizedExpression(left) ? left.expression : left;
  const value = isIdentifier(inner)
    ? (scope.resolve(inner.text)?.inferred ?? inferredOfExpr(target))
    : inferredOfExpr(target);
  return value !== undefined && value.type === undefined ? value : undefined;
}
