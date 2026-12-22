import ts from 'typescript';
import type { Expr } from '../../core/ir/nodes.js';
import { f64T, isF64 } from '../../core/ir/types.js';
import { abstractLiteralOf, noteF64Read } from './abstract-const.js';
import { foldNumericLit } from './fold-numeric-lit.js';
import { isConstEvaluableMathFn } from './math-alias.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { selectArmNodes, stripParens } from './select-arms.js';

export function statesType(n: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(n)) return statesType(n.expression);
  if (ts.isCallExpression(n)) {
    return ts.isIdentifier(n.expression) && ['i32', 'u32', 'f32'].includes(n.expression.text);
  }
  if (ts.isPrefixUnaryExpression(n)) return statesType(n.operand);
  if (ts.isBinaryExpression(n)) return statesType(n.left) || statesType(n.right);
  return false;
}

export function retargetF64DeclaredLit(expr: Expr, node: ts.Expression): Expr {
  const inner = stripParens(node);
  const arms = selectArmNodes(expr, inner);
  if (expr.op === 'select' && arms !== undefined) {
    const ifTrue = retargetF64DeclaredLit(expr.ifTrue, arms.whenTrue);
    const ifFalse = retargetF64DeclaredLit(expr.ifFalse, arms.whenFalse);
    return isF64(ifTrue.type) && isF64(ifFalse.type)
      ? { ...expr, type: f64T, ifTrue, ifFalse }
      : expr;
  }
  if (ts.isCallExpression(inner)) return mathOfWrittenNumbers(expr, inner);
  const folded = foldNumericLit(abstractLiteralOf(expr) ?? expr);
  if (folded.op !== 'lit' || typeof folded.value !== 'number') return expr;
  if (typeKey(folded.type) !== 'f32') return expr;
  noteF64Read(node, f64T);
  return { op: 'lit', type: f64T, value: folded.value };
}

function mathOfWrittenNumbers(expr: Expr, node: ts.CallExpression): Expr {
  if (expr.op !== 'call' || expr.declRef !== undefined || typeKey(expr.type) !== 'f32') return expr;
  if (expr.fn === 'f32' || !isConstEvaluableMathFn(expr.fn)) return expr;
  const args = expr.args.map((a, i) => {
    const written = node.arguments[i];
    return written === undefined || statesType(written) ? a : retargetF64DeclaredLit(a, written);
  });
  return args.every((a) => isF64(a.type)) ? { ...expr, type: f64T, args } : expr;
}
