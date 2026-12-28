import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, TypeNode } from 'typescript/ast';
import {
  isBindingElement,
  isClassLikeDeclaration,
  isFunctionDeclaration,
  isFunctionLike,
  isIdentifier,
  isParameterDeclaration,
  isTypeReferenceNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { declaredTypeNamesOf } from '../type-map.js';
import { SCALAR_AND_VEC_MAP } from '../type-map/scalar-names.js';
import { skipParens } from './paths.js';

function isPlainType(type: TypeNode | undefined): boolean {
  if (type === undefined) return false;
  if (type.kind === SyntaxKind.BooleanKeyword) return true;
  if (!isTypeReferenceNode(type) || !isIdentifier(type.typeName)) return false;
  const name = type.typeName.text;
  return (
    Object.hasOwn(SCALAR_AND_VEC_MAP, name) && !declaredTypeNamesOf(type.getSourceFile()).has(name)
  );
}

function functionAround(node: Node): Node | undefined {
  let at: Node | undefined = node.parent;
  while (at !== undefined && !isFunctionLike(at)) at = at.parent;
  return at;
}

function declarationsIn(owner: Node, name: string): readonly Node[] {
  const found: Node[] = [];
  const visit = (n: Node): void => {
    const isDeclaration =
      isParameterDeclaration(n) ||
      isVariableDeclaration(n) ||
      isBindingElement(n) ||
      isFunctionDeclaration(n) ||
      isClassLikeDeclaration(n);
    if (isDeclaration && n.name !== undefined && isIdentifier(n.name) && n.name.text === name)
      found.push(n);
    n.forEachChild(visit);
  };
  owner.forEachChild(visit);
  return found;
}

export function isPlainName(value: Expression): boolean {
  const name = skipParens(value);
  if (!isIdentifier(name)) return false;
  const owner = functionAround(name);
  if (owner === undefined) return false;
  const [declaration, another] = declarationsIn(owner, name.text);
  if (declaration === undefined || another !== undefined) return false;
  if (functionAround(declaration) !== owner) return false;
  if (isParameterDeclaration(declaration))
    return declaration.questionToken === undefined && isPlainType(declaration.type);
  return isVariableDeclaration(declaration) && isPlainType(declaration.type);
}
