import type { Decorator, Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isCallExpression,
  isDecorator,
  isFunctionDeclaration,
  isFunctionExpression,
  isParameterDeclaration,
} from 'typescript/ast/is';
import { nodeAtPosition } from '../positions.js';

function decoratorAt(sourceFile: SourceFile, position: number): Decorator | undefined {
  let node: Node | undefined = nodeAtPosition(sourceFile, position);
  while (node !== undefined) {
    if (isDecorator(node)) {
      const decorated = node.parent;
      if (isFunctionDeclaration(decorated)) {
        return isCallExpression(node.expression) ? undefined : node;
      }
      const onFunctionParameter =
        isParameterDeclaration(decorated) &&
        (isFunctionDeclaration(decorated.parent) ||
          isFunctionExpression(decorated.parent) ||
          isArrowFunction(decorated.parent));
      return onFunctionParameter ? node : undefined;
    }
    node = node.parent;
  }
  return undefined;
}

export function guardedDecoratorAt(sourceFile: SourceFile, offset: number): Decorator | undefined {
  return (
    decoratorAt(sourceFile, offset) ??
    (offset > 0 ? decoratorAt(sourceFile, offset - 1) : undefined)
  );
}
