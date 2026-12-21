import type { Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isCallExpression,
  isDecorator,
  isFunctionDeclaration,
  isFunctionExpression,
  isParameterDeclaration,
} from 'typescript/ast/is';
import { nodeAtPosition } from '../positions.js';

function isBareDecoratorOnFunction(sourceFile: SourceFile, position: number): boolean {
  let node: Node | undefined = nodeAtPosition(sourceFile, position);
  while (node !== undefined) {
    if (isDecorator(node)) {
      const decorated = node.parent;
      if (isFunctionDeclaration(decorated)) return !isCallExpression(node.expression);
      return (
        isParameterDeclaration(decorated) &&
        (isFunctionDeclaration(decorated.parent) ||
          isFunctionExpression(decorated.parent) ||
          isArrowFunction(decorated.parent))
      );
    }
    node = node.parent;
  }
  return false;
}

export function isDecoratorOnFunctionAt(sourceFile: SourceFile, offset: number): boolean {
  return (
    isBareDecoratorOnFunction(sourceFile, offset) ||
    (offset > 0 && isBareDecoratorOnFunction(sourceFile, offset - 1))
  );
}
