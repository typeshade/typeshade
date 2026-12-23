import type { Expression } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';

export function isEnumConstant(
  node: Expression,
  name: string,
  constants: ReadonlySet<string>,
): boolean {
  const inner = (child: Expression): boolean => isEnumConstant(child, name, constants);
  if (isNumericLiteral(node)) return true;
  if (isParenthesizedExpression(node)) return inner(node.expression);
  if (isPrefixUnaryExpression(node)) return inner(node.operand);
  if (isBinaryExpression(node)) return inner(node.left) && inner(node.right);
  if (isIdentifier(node)) return constants.has(node.text);
  return (
    isPropertyAccessExpression(node) &&
    isIdentifier(node.expression) &&
    node.expression.text === name &&
    constants.has(node.name.text)
  );
}
