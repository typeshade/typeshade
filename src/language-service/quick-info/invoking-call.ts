import { SyntaxKind, type CallExpression, type NewExpression, type Node } from 'typescript/ast';
import { isCallExpression, isNewExpression, isPropertyAccessExpression } from 'typescript/ast/is';

export function isConstructCall(call: CallExpression | NewExpression): boolean {
  return isNewExpression(call) || call.expression.kind === SyntaxKind.SuperKeyword;
}

export function invokingCallOf(node: Node): CallExpression | NewExpression | undefined {
  let target: Node = node;
  while (isPropertyAccessExpression(target.parent) && target.parent.name === target) {
    target = target.parent;
  }
  const call = target.parent;
  return (isCallExpression(call) || isNewExpression(call)) && call.expression === target
    ? call
    : undefined;
}
