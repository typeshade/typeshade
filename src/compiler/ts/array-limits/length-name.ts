import { SyntaxKind } from 'typescript/ast';
import type { EntityName, Node, TypeNode } from 'typescript/ast';
import {
  isCallExpression,
  isConditionalTypeNode,
  isIdentifier,
  isParenthesizedTypeNode,
  isQualifiedName,
  isTypeQueryNode,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { writtenLength } from './written-length.js';

export interface LengthName {
  readonly name: EntityName;
  readonly queried: boolean;
  readonly given?: number;
}

export function isLengthPosition(node: Node): boolean {
  let length = node;
  while (isParenthesizedTypeNode(length.parent)) length = length.parent;
  const array = length.parent;
  if (!isTypeReferenceNode(array) && !isCallExpression(array)) return false;
  const name = isTypeReferenceNode(array) ? array.typeName : array.expression;
  return isIdentifier(name) && name.text === 'array' && array.typeArguments?.[1] === length;
}

export const projectedLength = (length: number | undefined) => ({
  before: 'typeof ',
  after: ` extends never ? 0 : ${length === undefined ? 'number' : String(length)}`,
});

function queriedName(node: TypeNode): EntityName | undefined {
  if (!isTypeQueryNode(node) || (node.typeArguments?.length ?? 0) > 0) return undefined;
  const name = node.exprName;
  return isIdentifier(name) || isQualifiedName(name) ? name : undefined;
}

export function lengthNameOf(node: TypeNode | undefined): LengthName | undefined {
  if (node === undefined) return undefined;
  if (isParenthesizedTypeNode(node)) return lengthNameOf(node.type);
  if (isConditionalTypeNode(node)) {
    const name = queriedName(node.checkType);
    if (
      name === undefined ||
      node.extendsType.kind !== SyntaxKind.NeverKeyword ||
      writtenLength(node.trueType) !== 0
    )
      return undefined;
    if (node.falseType.kind === SyntaxKind.NumberKeyword) return { name, queried: false };
    const given = writtenLength(node.falseType);
    return given === undefined ? undefined : { name, queried: false, given };
  }
  if (isTypeReferenceNode(node))
    return (node.typeArguments?.length ?? 0) === 0
      ? { name: node.typeName, queried: false }
      : undefined;
  const name = queriedName(node);
  return name && { name, queried: true };
}
