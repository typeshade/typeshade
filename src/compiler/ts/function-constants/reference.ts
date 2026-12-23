import type {
  ClassDeclaration,
  Expression,
  FunctionDeclaration,
  Identifier,
  MethodDeclaration,
  Node,
  PropertyAccessExpression,
  PropertyDeclaration,
  VariableDeclaration,
} from 'typescript/ast';
import { NodeFlags } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrowFunction,
  isClassDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isMethodDeclaration,
  isObjectLiteralExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isShorthandPropertyAssignment,
  isTypeNode,
  isSpreadElement,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { emittedMemberName, writtenMemberName } from '../class-names/member-names.js';
import { isStaticMember } from '../class-names/member-modifiers.js';
import { emittedClassName } from '../class-names/static-fields.js';
import { emittedNameOf } from '../declared-name.js';
import { namespaceMemberOf } from '../file-function.js';
import { declarationOf, functionAround } from '../lower/closures.js';
import { methodFnName } from '../lower/class-methods/model.js';
import { functionTypeOf } from '../lower/function-types.js';
import { localFunctionOf } from '../lower/local-functions/model.js';
import { contractTypeOf, writtenUnder } from '../lower/local-functions/typed-signature.js';

export type ConstantSite = VariableDeclaration | PropertyDeclaration;

export interface FunctionReference {
  readonly at: Identifier | PropertyAccessExpression;
  readonly emitted: string;
  readonly generic: boolean;
}

const isConstAt = (decl: VariableDeclaration): boolean => {
  const list = decl.parent;
  return (
    functionAround(decl) === undefined &&
    isVariableDeclarationList(list) &&
    (list.flags & NodeFlags.Const) !== 0
  );
};

function ofClassMember(
  cls: ClassDeclaration,
  access: PropertyAccessExpression,
  from: Node,
  seen: Set<Node>,
): FunctionReference | undefined {
  const inside = from.parent === cls;
  if (cls.name === undefined || (!inside && cls.end > from.pos)) return undefined;
  const name = access.name.text;
  const member = cls.members.find(
    (m): m is MethodDeclaration | PropertyDeclaration =>
      (isMethodDeclaration(m) || isPropertyDeclaration(m)) &&
      isStaticMember(m) &&
      writtenMemberName(m.name) === name,
  );
  if (member === undefined) return undefined;
  if (inside && isPropertyDeclaration(member) && member.end > from.pos) return undefined;
  const emitted = methodFnName(emittedClassName(cls)!, emittedMemberName(name));
  if (isMethodDeclaration(member)) return { at: access, emitted, generic: false };
  if (seen.has(member) || member.initializer === undefined) return undefined;
  seen.add(member);
  const held = writtenUnder(member.initializer);
  if (isArrowFunction(held) || isFunctionExpression(held)) {
    return { at: access, emitted, generic: false };
  }
  return referenceOfExpression(held, member, seen) === undefined
    ? undefined
    : { at: access, emitted, generic: false };
}

function referenceOfExpression(
  expr: Expression,
  from: Node,
  seen: Set<Node>,
): FunctionReference | undefined {
  const at = writtenUnder(expr);
  if (isIdentifier(at)) {
    const decl = declarationOf(at);
    if (decl === undefined) return undefined;
    if (isFunctionDeclaration(decl)) {
      return decl.body === undefined || functionAround(decl) !== undefined
        ? undefined
        : functionDeclared(at, decl);
    }
    if (!isVariableDeclaration(decl) || !isConstAt(decl) || decl.end > from.pos) return undefined;
    if (seen.has(decl) || !isIdentifier(decl.name)) return undefined;
    seen.add(decl);
    if (localFunctionOf(decl) === undefined) {
      if (decl.initializer === undefined) return undefined;
      if (referenceOfExpression(decl.initializer, decl, seen) === undefined) return undefined;
    }
    return { at, emitted: emittedNameOf(decl, decl.name.text), generic: false };
  }
  if (!isPropertyAccessExpression(at)) return undefined;
  const member = namespaceMemberOf(at);
  if (member !== undefined) {
    if (isFunctionDeclaration(member)) return functionDeclared(at, member);
    if (!isVariableDeclaration(member) || !isIdentifier(member.name)) return undefined;
    if (member.end > from.pos || seen.has(member)) return undefined;
    seen.add(member);
    const held =
      localFunctionOf(member) !== undefined ||
      (member.initializer !== undefined &&
        referenceOfExpression(member.initializer, member, seen) !== undefined);
    return held
      ? { at, emitted: emittedNameOf(member, member.name.text), generic: false }
      : undefined;
  }
  if (!isIdentifier(at.expression)) return undefined;
  const root = declarationOf(at.expression);
  return root !== undefined && isClassDeclaration(root)
    ? ofClassMember(root, at, from, seen)
    : undefined;
}

function functionDeclared(
  at: Identifier | PropertyAccessExpression,
  decl: FunctionDeclaration,
): FunctionReference {
  return {
    at,
    emitted: emittedNameOf(decl, decl.name!.text),
    generic: decl.typeParameters !== undefined,
  };
}

export function functionReference(decl: ConstantSite): FunctionReference | undefined {
  if (decl.initializer === undefined) return undefined;
  const found = referenceOfExpression(decl.initializer, decl, new Set([decl]));
  if (found === undefined || !found.generic) return found;
  return functionTypeOf(contractType(decl)) === undefined ? undefined : found;
}

export const contractType = (decl: ConstantSite) =>
  isVariableDeclaration(decl) ? contractTypeOf(decl) : decl.type;

function holdsFunctions(expr: Expression, decl: ConstantSite): boolean {
  const at = writtenUnder(expr);
  if (isArrowFunction(at) || isFunctionExpression(at)) return true;
  if (isArrayLiteralExpression(at)) {
    return at.elements.some((e) => holdsFunctions(isSpreadElement(e) ? e.expression : e, decl));
  }
  if (isObjectLiteralExpression(at)) {
    return at.properties.some(
      (p) =>
        (isPropertyAssignment(p) && holdsFunctions(p.initializer, decl)) ||
        (isShorthandPropertyAssignment(p) && holdsFunctions(p.name as Identifier, decl)),
    );
  }
  if (referenceOfExpression(at, decl, new Set([decl])) !== undefined) return true;
  if (!isIdentifier(at)) return false;
  const of = declarationOf(at);
  return of !== undefined && isVariableDeclaration(of) && of.end <= decl.pos && isFunctionData(of);
}

export function writesArrow(decl: ConstantSite): boolean {
  const walk = (at: Node): true | undefined =>
    isArrowFunction(at) || isFunctionExpression(at) ? true : at.forEachChild(walk);
  return decl.initializer !== undefined && walk(decl.initializer) === true;
}

export function laterReadOf(at: Node, decl: ConstantSite): Identifier | undefined {
  if (isArrowFunction(at) || isFunctionExpression(at) || isTypeNode(at)) return undefined;
  if (isIdentifier(at)) {
    const of = declarationOf(at);
    if (of !== undefined && isVariableDeclaration(of) && of.end > decl.pos) return at;
    return undefined;
  }
  if (isPropertyAccessExpression(at)) return laterReadOf(at.expression, decl);
  if (isPropertyAssignment(at)) return laterReadOf(at.initializer, decl);
  return at.forEachChild((child) => laterReadOf(child, decl));
}

export function isFunctionData(decl: ConstantSite): boolean {
  if (decl.initializer === undefined) return false;
  const at = writtenUnder(decl.initializer);
  if (isIdentifier(at)) return holdsFunctions(at, decl);
  return (
    (isArrayLiteralExpression(at) || isObjectLiteralExpression(at)) && holdsFunctions(at, decl)
  );
}

export const isFunctionConstant = (decl: ConstantSite): boolean =>
  (isVariableDeclaration(decl) && localFunctionOf(decl) !== undefined) ||
  functionReference(decl) !== undefined ||
  isFunctionData(decl);
