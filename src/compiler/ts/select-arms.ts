import type { Expression } from 'typescript/ast';
import {
  isCallExpression,
  isConditionalExpression,
  isIdentifier,
  isParenthesizedExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../core/ir/nodes.js';

export interface SelectArmNodes {
  readonly whenTrue: Expression;
  readonly whenFalse: Expression;
}

export function stripParens(node: Expression): Expression {
  return isParenthesizedExpression(node) ? stripParens(node.expression) : node;
}

export function selectArmNodes(expr: Expr, node: Expression): SelectArmNodes | undefined {
  if (isConditionalExpression(node)) {
    return { whenTrue: node.whenTrue, whenFalse: node.whenFalse };
  }
  if (
    expr.op === 'select' &&
    isCallExpression(node) &&
    isIdentifier(node.expression) &&
    node.expression.text === 'select' &&
    node.arguments.length === 3
  ) {
    return { whenTrue: node.arguments[1]!, whenFalse: node.arguments[0]! };
  }
  return undefined;
}
