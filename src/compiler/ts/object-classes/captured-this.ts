import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  FunctionLikeDeclaration,
  Identifier,
  Node,
  ObjectLiteralExpression,
} from 'typescript/ast';
import {
  isCallExpression,
  isIdentifier,
  isMethodDeclaration,
  isObjectLiteralElementLike,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isShorthandPropertyAssignment,
  isSpreadAssignment,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { getCombinedNodeFlags } from 'typescript/ast/utils';
import { THIS_CAPTURE, irNameOf, type Binding, type LoweringScope } from '../context.js';
import type { Expr } from '../../../core/ir/nodes.js';
import { literalClassName } from './registry.js';
import { functionAround } from '../lower/closures.js';
import { thisOwnerOf } from '../lower/this-owner.js';

function heldThis(owner: Node, scope: LoweringScope): Binding | undefined {
  return owner === thisOwnerOf(scope.ownerNode())
    ? (scope.bindingOfDeclaration(THIS_CAPTURE) ?? scope.resolve('this'))
    : scope.bindingOfDeclaration(owner);
}

function isOnlyClassOf(held: Binding, owner: Node, scope: LoweringScope): boolean {
  if (held.type.kind !== 'struct') return false;
  const body = owner.parent;
  if (isObjectLiteralExpression(body)) return held.type.name === literalClassName(body);
  const made = scope.classOrigins().filter((s) => (s.classNode ?? s.members?.node) === body);
  return made.length === 1 && made[0]!.decl.name === held.type.name;
}

const skipParens = (e: Expression): Expression => {
  let at = e;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  return at;
};

function readsMember(use: Expression, literal: ObjectLiteralExpression): boolean {
  const at = skipParens(use);
  const access = at.parent;
  if (!isPropertyAccessExpression(access) || access.expression !== at) return false;
  const method = literal.properties.some(
    (p) => isMethodDeclaration(p) && p.name.getText() === access.name.text,
  );
  const called = skipParens(access);
  return !method || (isCallExpression(called.parent) && called.parent.expression === called);
}

function givesItselfAway(literal: ObjectLiteralExpression): boolean {
  const bareThis = (n: Node): boolean =>
    n.kind === SyntaxKind.ThisKeyword
      ? !readsMember(n as Expression, literal)
      : n.forEachChild(bareThis) === true;
  return bareThis(literal);
}

function staysInFunction(literal: ObjectLiteralExpression): boolean {
  if (givesItselfAway(literal)) return false;
  const at = skipParens(literal);
  const held = at.parent;
  if (!isVariableDeclaration(held)) return readsMember(literal, literal);
  const around = functionAround(literal) as FunctionLikeDeclaration | undefined;
  if (!isIdentifier(held.name) || held.type !== undefined || around?.body === undefined)
    return false;
  if ((getCombinedNodeFlags(held) & NodeFlags.Const) === 0) return false;
  const name = held.name;
  const strays = (n: Node): boolean =>
    isIdentifier(n) && n !== name && n.text === name.text && !isMemberName(n)
      ? functionAround(n) !== around || !readsMember(n, literal)
      : n.forEachChild(strays) === true;
  return !strays(around.body);
}

function isMemberName(n: Identifier): boolean {
  const p = n.parent;
  return (
    (isPropertyAccessExpression(p) && p.name === n) ||
    (isPropertyAssignment(p) && p.name === n) ||
    (isObjectLiteralElementLike(p) &&
      !isShorthandPropertyAssignment(p) &&
      !isSpreadAssignment(p) &&
      p.name === n)
  );
}

export const bindingRef = (held: Binding): Expr => ({
  op: held.kind === 'param' ? 'param' : 'varref',
  type: held.type,
  name: irNameOf(held),
});

export type CopyOfThis =
  { readonly held: Binding } | { readonly held?: undefined; readonly reason: string };

const refused = (reason: string): CopyOfThis => ({ reason });

export function safeCopyOfThis(
  owner: Node,
  literal: ObjectLiteralExpression,
  scope: LoweringScope,
): CopyOfThis {
  const held = heldThis(owner, scope);
  if (held === undefined) return refused('The function around the literal does not hold it.');
  const cannotBeWritten = held.mutable === false;
  const hasOneType = isOnlyClassOf(held, owner, scope);
  const endsWithTheCall = staysInFunction(literal);
  if (cannotBeWritten && hasOneType && endsWithTheCall) return { held };
  if (!cannotBeWritten)
    return refused(
      'The literal holds a copy of that object, and the method around the literal can write it.',
    );
  return refused(
    hasOneType
      ? 'The literal holds a copy of that object, and the literal is used in another way than ' +
          'through its members in the function that builds it.'
      : 'The method around the literal is compiled for more than one class.',
  );
}
