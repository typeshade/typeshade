import { SyntaxKind } from 'typescript/ast';
import type { Expression } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isIdentifier,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../core/ir/nodes.js';
import { f64T, isF64 } from '../../core/ir/types.js';
import { F64_SCALAR_FORMS } from '../../core/fp64/twins.js';
import { abstractLiteralOf, noteF64Read } from './abstract-const.js';
import { FIXED_LITERAL_KINDS } from './fixed-literal-kinds.js';
import { foldNumericLit } from './fold-numeric-lit.js';
import { counterAsDouble } from './lower/counter-value.js';
import { isWrapper } from './link/plain/wrappers.js';
import { expandMath, expansionOf } from './math-expand.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { selectArmNodes } from './select-arms.js';

export function statesType(n: Expression): boolean {
  if (isWrapper(n)) return statesType(n.expression);
  if (isCallExpression(n)) {
    return isIdentifier(n.expression) && ['i32', 'u32', 'f32', 'f64'].includes(n.expression.text);
  }
  if (isPrefixUnaryExpression(n)) return statesType(n.operand);
  if (isBinaryExpression(n)) return statesType(n.left) || statesType(n.right);
  return false;
}

function computedAt(n: Expression): Expression {
  if (isWrapper(n)) return computedAt(n.expression);
  return isPrefixUnaryExpression(n) && n.operator === SyntaxKind.PlusToken
    ? computedAt(n.operand)
    : n;
}

export function retargetF64DeclaredLit(expr: Expr, node: Expression): Expr {
  const literals: Expression[] = [];
  const written = asDouble(expr, node, literals);
  if (written === undefined) return expr;
  for (const literal of literals) noteF64Read(literal, f64T);
  return written;
}

function asDouble(expr: Expr, node: Expression, literals: Expression[]): Expr | undefined {
  if (isF64(expr.type)) return expr;
  const counter = counterAsDouble(expr);
  if (counter !== undefined) return counter;
  const inner = computedAt(node);
  const arms = selectArmNodes(expr, inner);
  if (expr.op === 'select' && arms !== undefined) {
    const { whenTrue, whenFalse } = arms;
    const sides = allDoubles([expr.ifTrue, expr.ifFalse], [whenTrue, whenFalse], literals);
    return sides && { ...expr, type: f64T, ifTrue: sides[0]!, ifFalse: sides[1]! };
  }
  if (isCallExpression(inner)) return callOfDoubles(expr, inner.arguments, literals);
  const folded = foldNumericLit(abstractLiteralOf(expr) ?? expr);
  if (folded.op === 'lit' && typeof folded.value === 'number') {
    if (typeKey(folded.type) !== 'f32' || statesType(inner)) return undefined;
    if (expr.op === 'lit' || Number.isFinite(Math.fround(folded.value))) {
      literals.push(node);
      return { op: 'lit', type: f64T, value: folded.value };
    }
    if (expr.op === 'varref') return { op: 'call', type: f64T, fn: 'f64', args: [expr] };
  }
  if (isPrefixUnaryExpression(inner) && expr.op === 'unop') {
    const a = asDouble(expr.a, inner.operand, literals);
    return a && { ...expr, type: f64T, a };
  }
  if (!isBinaryExpression(inner)) return undefined;
  const sides = [inner.left, inner.right];
  if (expr.op !== 'binop') return callOfDoubles(expr, sides, literals);
  const operands =
    typeKey(expr.type) === 'f32' ? allDoubles([expr.a, expr.b], sides, literals) : undefined;
  return operands && { ...expr, type: f64T, a: operands[0]!, b: operands[1]! };
}

function callOfDoubles(
  expr: Expr,
  nodes: readonly Expression[],
  literals: Expression[],
): Expr | undefined {
  if (typeKey(expr.type) !== 'f32') return undefined;
  const expansion = expansionOf(expr);
  if (expansion !== undefined) {
    const args = allDoubles(expansion.args, nodes, literals);
    return args && (expandMath(expansion.id, args) as Expr);
  }
  if (expr.op !== 'call' || expr.declRef !== undefined) return undefined;
  if (!F64_SCALAR_FORMS.has(expr.fn)) return undefined;
  const args = allDoubles(expr.args, nodes, literals, FIXED_LITERAL_KINDS[expr.fn]);
  return args && { ...expr, type: f64T, args };
}

function allDoubles(
  exprs: readonly Expr[],
  nodes: readonly Expression[],
  literals: Expression[],
  keeps: Readonly<Record<number, unknown>> = {},
): readonly Expr[] | undefined {
  if (exprs.length !== nodes.length) return undefined;
  const doubles = exprs.map((e, i) => (keeps[i] ? e : asDouble(e, nodes[i]!, literals)));
  return doubles.every((e) => e !== undefined) ? doubles : undefined;
}
