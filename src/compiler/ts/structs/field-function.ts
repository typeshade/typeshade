import type {
  AccessorDeclaration,
  ConstructorDeclaration,
  Node,
  ParameterDeclaration,
  PropertyDeclaration,
  PropertyName,
} from 'typescript/ast';
import {
  isArrowFunction,
  isFunctionExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyDeclaration,
  isSatisfiesExpression,
} from 'typescript/ast/is';
import { isStaticMember } from '../class-names/member-modifiers.js';
import type { ClassMethod, FieldFunction } from '../struct-model.js';
import { functionParams } from '../lower/function-types.js';

export function holderOfValue(node: Node): Node {
  let at = node.parent;
  while (at !== undefined && (isParenthesizedExpression(at) || isSatisfiesExpression(at))) {
    at = at.parent;
  }
  return at;
}

export const isFieldFunction = (node: Node | undefined): node is FieldFunction =>
  node !== undefined &&
  (isArrowFunction(node) || isFunctionExpression(node)) &&
  node.parent !== undefined &&
  isPropertyDeclaration(holderOfValue(node));

export function fieldOf(fn: FieldFunction): PropertyDeclaration {
  const field = holderOfValue(fn);
  if (!isPropertyDeclaration(field)) throw new Error('a field function is held by a field');
  return field;
}

type Member = ClassMethod | AccessorDeclaration;

export const memberNameOf = (member: Member): PropertyName =>
  isFieldFunction(member) ? fieldOf(member).name : member.name;

export const memberSiteOf = (member: Member | ConstructorDeclaration): Node =>
  isFieldFunction(member) ? fieldOf(member) : member;

const isThisParameter = (p: ParameterDeclaration): boolean =>
  isIdentifier(p.name) && p.name.text === 'this';

export const ownParameters = (
  member: Member | ConstructorDeclaration,
): readonly ParameterDeclaration[] =>
  isFieldFunction(member) &&
  member.parameters[0] !== undefined &&
  isThisParameter(member.parameters[0])
    ? member.parameters.slice(1)
    : member.parameters;

export const memberFunctionParams = (member: Member): ReadonlySet<number> =>
  functionParams(member, ownParameters(member));

export const isStaticArrow = (node: Node): boolean =>
  isArrowFunction(node) && isFieldFunction(node) && isStaticMember(node);
