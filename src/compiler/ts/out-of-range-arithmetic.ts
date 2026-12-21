// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { ts } from './api/index.js';
import type { Expr } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { isIntegerSelection } from './integer-literal-tree.js';

type Found = { readonly value: number; readonly node: ts.Expression } | undefined;

export function outOfRangeInArithmetic(
  expr: Expr,
  inner: ts.Expression,
  target: ShaderType,
  look: (part: Expr, partNode: ts.Expression, target: ShaderType) => Found,
): Found {
  if (expr.op !== 'binop' || !ts.isBinaryExpression(inner) || !isIntegerSelection(inner)) {
    return undefined;
  }
  return look(expr.a, inner.left, target) ?? look(expr.b, inner.right, target);
}
