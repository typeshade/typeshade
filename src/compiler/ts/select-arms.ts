import { ts } from './api/index.js';
import type { Expr } from '../../core/ir/nodes.js';

export interface SelectArmNodes {
  readonly whenTrue: ts.Expression;
  readonly whenFalse: ts.Expression;
}

export function stripParens(node: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(node) ? stripParens(node.expression) : node;
}

export function selectArmNodes(expr: Expr, node: ts.Expression): SelectArmNodes | undefined {
  if (ts.isConditionalExpression(node)) {
    return { whenTrue: node.whenTrue, whenFalse: node.whenFalse };
  }
  if (
    expr.op === 'select' &&
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'select' &&
    node.arguments.length === 3
  ) {
    return { whenTrue: node.arguments[1]!, whenFalse: node.arguments[0]! };
  }
  return undefined;
}
