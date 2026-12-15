// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import type { Expr } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { isIntegerSelection, isIntegerWrittenValue } from './integer-literal-tree.js';
import { fitsTarget, retargetIntLitCtx } from './lit-coerce.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { selectArmNodes, stripParens } from './select-arms.js';

const OPERATORS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.AsteriskToken,
]);

export function retargetIntegerSelection(
  expr: Expr,
  node: ts.Expression,
  target: ShaderType,
): Expr {
  const inner = stripParens(node);
  if (!isIntegerSelection(inner)) return expr;
  const operand = (part: Expr, partNode: ts.Expression): Expr => {
    const nested = retargetIntegerSelection(part, partNode, target);
    if (nested !== part) return nested;
    const typed = retargetIntLitCtx(part, partNode, target);
    if (typeKey(typed.type) === typeKey(target)) return typed;
    return part.op === 'lit' &&
      typeof part.value === 'number' &&
      Number.isInteger(part.value) &&
      fitsTarget(part.value, target) &&
      isIntegerWrittenValue(partNode)
      ? { op: 'lit', type: target, value: part.value }
      : typed;
  };
  const same = (a: Expr, b: Expr): boolean =>
    typeKey(a.type) === typeKey(target) && typeKey(b.type) === typeKey(target);
  if (
    expr.op === 'binop' &&
    ts.isBinaryExpression(inner) &&
    OPERATORS.has(inner.operatorToken.kind)
  ) {
    const a = operand(expr.a, inner.left);
    const b = operand(expr.b, inner.right);
    return same(a, b) ? { ...expr, type: target, a, b } : expr;
  }
  const arms = selectArmNodes(expr, inner);
  if (expr.op === 'select' && arms !== undefined) {
    const ifTrue = operand(expr.ifTrue, arms.whenTrue);
    const ifFalse = operand(expr.ifFalse, arms.whenFalse);
    return same(ifTrue, ifFalse) ? { ...expr, type: target, ifTrue, ifFalse } : expr;
  }
  return expr;
}
