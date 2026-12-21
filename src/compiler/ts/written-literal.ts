import { ts } from './api/index.js';
import type { Expr } from '../../core/ir/nodes.js';
import { f64T } from '../../core/ir/types.js';
import { abstractLiteralOf, noteF64Read } from './abstract-const.js';
import { foldNumericLit } from './fold-numeric-lit.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { stripParens } from './select-arms.js';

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
  if (ts.isCallExpression(stripParens(node))) return expr;
  const folded = foldNumericLit(abstractLiteralOf(expr) ?? expr);
  if (folded.op !== 'lit' || typeof folded.value !== 'number') return expr;
  if (typeKey(folded.type) !== 'f32') return expr;
  noteF64Read(node, f64T);
  return { op: 'lit', type: f64T, value: folded.value };
}
