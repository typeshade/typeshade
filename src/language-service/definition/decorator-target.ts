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

function isBareDecoratorOnFunction(node: Decorator): boolean {
  const decorated = node.parent;
  if (isFunctionDeclaration(decorated)) return !isCallExpression(node.expression);
  return (
    isParameterDeclaration(decorated) &&
    (isFunctionDeclaration(decorated.parent) ||
      isFunctionExpression(decorated.parent) ||
      isArrowFunction(decorated.parent))
  );
}

function isInsideBareDecoratorAt(sourceFile: SourceFile, offset: number): boolean {
  for (let node: Node | undefined = nodeAtPosition(sourceFile, offset); node; node = node.parent) {
    if (isDecorator(node)) return isBareDecoratorOnFunction(node);
  }
  return false;
}

export function isStageDecoratorAt(sourceFile: SourceFile, offset: number): boolean {
  return (
    isInsideBareDecoratorAt(sourceFile, offset) ||
    (offset > 0 && isInsideBareDecoratorAt(sourceFile, offset - 1))
  );
}
