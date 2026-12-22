import ts from 'typescript';
import { THIS_CAPTURE, irNameOf, type Binding, type LoweringScope } from '../context.js';
import type { Expr } from '../../../core/ir/nodes.js';
import { literalClassName } from './registry.js';
import { functionAround, thisOwnerOf } from '../lower/closures.js';

function heldThis(owner: ts.Node, scope: LoweringScope): Binding | undefined {
  return owner === thisOwnerOf(scope.ownerNode())
    ? (scope.bindingOfDeclaration(THIS_CAPTURE) ?? scope.resolve('this'))
    : scope.bindingOfDeclaration(owner);
}

function isOnlyClassOf(held: Binding, owner: ts.Node, scope: LoweringScope): boolean {
  if (held.type.kind !== 'struct') return false;
  const body = owner.parent;
  if (ts.isObjectLiteralExpression(body)) return held.type.name === literalClassName(body);
  const made = scope.classOrigins().filter((s) => (s.classNode ?? s.members?.node) === body);
  return made.length === 1 && made[0]!.decl.name === held.type.name;
}

const skipParens = (e: ts.Expression): ts.Expression => {
  let at = e;
  while (ts.isParenthesizedExpression(at.parent)) at = at.parent;
  return at;
};

function readsMember(use: ts.Expression, literal: ts.ObjectLiteralExpression): boolean {
  const at = skipParens(use);
  const access = at.parent;
  if (!ts.isPropertyAccessExpression(access) || access.expression !== at) return false;
  const method = literal.properties.some(
    (p) => ts.isMethodDeclaration(p) && p.name.getText() === access.name.text,
  );
  const called = skipParens(access);
  return !method || (ts.isCallExpression(called.parent) && called.parent.expression === called);
}

function givesItselfAway(literal: ts.ObjectLiteralExpression): boolean {
  const bareThis = (n: ts.Node): boolean =>
    n.kind === ts.SyntaxKind.ThisKeyword
      ? !readsMember(n as ts.Expression, literal)
      : ts.forEachChild(n, bareThis) === true;
  return bareThis(literal);
}

export function staysInFunction(literal: ts.ObjectLiteralExpression): boolean {
  if (givesItselfAway(literal)) return false;
  const at = skipParens(literal);
  const held = at.parent;
  if (!ts.isVariableDeclaration(held)) return readsMember(literal, literal);
  const around = functionAround(literal) as ts.FunctionLikeDeclaration | undefined;
  if (!ts.isIdentifier(held.name) || held.type !== undefined || around?.body === undefined)
    return false;
  if ((ts.getCombinedNodeFlags(held) & ts.NodeFlags.Const) === 0) return false;
  const name = held.name;
  const strays = (n: ts.Node): boolean =>
    ts.isIdentifier(n) && n !== name && n.text === name.text && !isMemberName(n)
      ? functionAround(n) !== around || !readsMember(n, literal)
      : ts.forEachChild(n, strays) === true;
  return !strays(around.body);
}

function isMemberName(n: ts.Identifier): boolean {
  const p = n.parent;
  return (
    (ts.isPropertyAccessExpression(p) && p.name === n) ||
    (ts.isPropertyAssignment(p) && p.name === n) ||
    (ts.isObjectLiteralElementLike(p) && !ts.isShorthandPropertyAssignment(p) && p.name === n)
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
  owner: ts.Node,
  literal: ts.ObjectLiteralExpression,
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
