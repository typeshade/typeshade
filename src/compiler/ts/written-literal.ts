import type { Expression } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../core/ir/nodes.js';
import { f64T } from '../../core/ir/types.js';
import { abstractLiteralOf, noteF64Read } from './abstract-const.js';
import { foldNumericLit } from './fold-numeric-lit.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { stripParens } from './select-arms.js';
import { callsConstructor } from './abstract-const/constructor-callee.js';

export function statesType(n: Expression): boolean {
  if (isParenthesizedExpression(n)) return statesType(n.expression);
  if (isCallExpression(n)) return callsConstructor(n, /^[iuf]32$/);
  if (isPrefixUnaryExpression(n)) return statesType(n.operand);
  if (isBinaryExpression(n)) return statesType(n.left) || statesType(n.right);
  return false;
}

export function retargetF64DeclaredLit(expr: Expr, node: Expression): Expr {
  if (isCallExpression(stripParens(node))) return expr;
  const folded = foldNumericLit(abstractLiteralOf(expr) ?? expr);
  if (folded.op !== 'lit' || typeof folded.value !== 'number') return expr;
  if (typeKey(folded.type) !== 'f32') return expr;
  noteF64Read(node, f64T);
  return { op: 'lit', type: f64T, value: folded.value };
}
