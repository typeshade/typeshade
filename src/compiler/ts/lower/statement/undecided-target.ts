import { inferredOfExpr, type InferredValue } from '../../use-inference.js';
import { ts } from '../../api/index.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';

export function undecidedTarget(
  left: ts.Expression,
  scope: LoweringScope,
  target?: Expr,
): InferredValue | undefined {
  const inner = ts.isParenthesizedExpression(left) ? left.expression : left;
  const value = ts.isIdentifier(inner)
    ? (scope.resolve(inner.text)?.inferred ?? inferredOfExpr(target))
    : inferredOfExpr(target);
  return value !== undefined && value.type === undefined ? value : undefined;
}
