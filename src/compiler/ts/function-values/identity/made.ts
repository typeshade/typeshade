// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { Node } from 'typescript/ast';
import {
  isArrowFunction,
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isPropertyDeclaration,
  isSetAccessorDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { mixinClassOf, returnedClass } from '../../mixins.js';
import type { Origin, WrittenOrigin } from './origin.js';

const isBody = (n: Node): boolean =>
  isArrowFunction(n) ||
  isFunctionExpression(n) ||
  isFunctionDeclaration(n) ||
  isMethodDeclaration(n) ||
  isConstructorDeclaration(n) ||
  isGetAccessorDeclaration(n) ||
  isSetAccessorDeclaration(n) ||
  (isPropertyDeclaration(n) && !isStaticMember(n));

function bodyAround(node: Node): Node | undefined {
  for (let at: Node | undefined = node.parent; at !== undefined; at = at.parent) {
    if (isBody(at)) return at;
  }
  return undefined;
}

function isMadeOnce({ node, application }: WrittenOrigin): boolean {
  const around = bodyAround(node);
  if (around === undefined) return true;
  return (
    application !== undefined &&
    bodyAround(application) === undefined &&
    isFunctionDeclaration(around) &&
    returnedClass(around) === mixinClassOf(application)
  );
}

export const madeByABody = (origin: Origin): boolean =>
  origin.kind === 'method' || (origin.kind === 'written' && !isMadeOnce(origin));

function nameOfBody(body: Node): string | undefined {
  if (isPropertyDeclaration(body) || isConstructorDeclaration(body)) {
    const cls = body.parent;
    return isClassLikeDeclaration(cls) ? cls.name?.text : undefined;
  }
  const own = (body as { name?: Node }).name;
  if (own !== undefined && isIdentifier(own)) return own.text;
  const holder = body.parent;
  return isVariableDeclaration(holder) && isIdentifier(holder.name) ? holder.name.text : undefined;
}

export function madeSentence(origin: Origin): string {
  if (origin.kind === 'method') {
    return `the method "${origin.name}" read from an object, and a method value holds its object`;
  }
  const node = (origin as { node: Node }).node;
  const body = bodyAround(node)!;
  const outer = nameOfBody(body);
  const where = outer === undefined ? 'a function' : `"${outer}"`;
  const own = isFunctionDeclaration(node) ? node.name?.text : undefined;
  const what = isArrowFunction(node)
    ? 'the arrow function'
    : own !== undefined
      ? `the function "${own}"`
      : isMethodDeclaration(node)
        ? 'the method'
        : 'the function expression';
  const again = isPropertyDeclaration(body)
    ? `each time a ${where} is made`
    : `each time ${where} runs`;
  return `${what} in ${where}, and JavaScript makes a new function ${again}`;
}
