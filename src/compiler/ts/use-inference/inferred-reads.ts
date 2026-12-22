import type { Expression, Node } from 'typescript/ast';
import { isParenthesizedExpression } from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import { nodeRunTable } from '../source-file/run-state.js';
import type { InferredValue } from '../use-inference.js';

const readByExpr = new WeakMap<Expr, InferredValue>();
const readByNode = nodeRunTable<Node, InferredValue>();

export function markInferredRead<E extends Expr>(
  expr: E,
  node: Node,
  value: InferredValue | undefined,
): E {
  if (value !== undefined) {
    readByExpr.set(expr, value);
    if (value.list === undefined || expr.type.kind !== 'array') readByNode.set(node, value);
  }
  return expr;
}

function stripParens(node: Expression): Expression {
  return isParenthesizedExpression(node) ? stripParens(node.expression) : node;
}

export function inferredReadAt(node: Expression): InferredValue | undefined {
  return readByNode.get(stripParens(node));
}

export function inferredOfExpr(expr: Expr | undefined): InferredValue | undefined {
  return expr === undefined ? undefined : readByExpr.get(expr);
}
