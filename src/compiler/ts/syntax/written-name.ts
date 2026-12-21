import type {
  AccessorDeclaration,
  ArrowFunction,
  ConstructorDeclaration,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  MethodDeclaration,
  PropertyName,
} from 'typescript/ast';
import { isArrowFunction, isConstructorDeclaration } from 'typescript/ast/is';

export function writtenNameOf(
  node:
    | FunctionDeclaration
    | FunctionExpression
    | ArrowFunction
    | MethodDeclaration
    | AccessorDeclaration
    | ConstructorDeclaration,
): Identifier | PropertyName | undefined {
  return isArrowFunction(node) || isConstructorDeclaration(node) ? undefined : node.name;
}
