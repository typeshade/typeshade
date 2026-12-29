import type {
  ClassDeclaration,
  Expression,
  FunctionDeclaration,
  Identifier,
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
import { emittedMemberName } from '../class-names/member-names.js';
import { emittedClassName } from '../class-names/static-fields.js';
import { emittedNameOf } from '../declared-name.js';
import { namespaceMemberOf } from '../file-function.js';
import { declarationOf, functionAround } from '../lower/closures.js';
import { isCompiledInCopies } from '../lower/class-methods/compiled-in-copies.js';
import { classHolding, staticBodies } from '../class-names/static-chain.js';
import { nearestIn } from '../class-names/static-member.js';
import { methodFnName } from '../joined-names.js';
import { functionTypeOf } from '../lower/function-types.js';
import { localFunctionOf } from '../lower/local-functions/model.js';
import { writtenUnder } from '../syntax/written-under.js';
import { contractTypeOf } from '../lower/local-functions/typed-signature.js';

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

const holdsArrow = (member: PropertyDeclaration): boolean =>
  member.initializer !== undefined && isArrowFunction(writtenUnder(member.initializer));

function ofClassMember(
  cls: ClassDeclaration,
  access: PropertyAccessExpression,
  from: Node,
  seen: Set<Node>,
): FunctionReference | undefined {
  const inside = from.parent === cls;
  if (cls.name === undefined || (!inside && cls.end > from.pos)) return undefined;
  const name = access.name.text;
  const bodies = staticBodies(cls);
  const found = nearestIn(bodies, name);
  if (found === undefined) return undefined;
  if (found.kind === 'merged') return ofNamespaceMember(access, found.declared[0]!, from, seen);
  const member = found.declared.find((m) => isMethodDeclaration(m) || isPropertyDeclaration(m));
  const owner = classHolding(bodies, found.body);
  if (member === undefined || owner === undefined) return undefined;
  if (inside && isPropertyDeclaration(member) && member.end > from.pos) return undefined;
  const copied = isMethodDeclaration(member) || holdsArrow(member);
  const emitted = methodFnName(
    access.getSourceFile(),
    emittedClassName(copied ? cls : owner)!,
    emittedMemberName(name),
  );
  if (isMethodDeclaration(member)) {
    return { at: access, emitted, generic: isCompiledInCopies(member) };
  }
  if (seen.has(member) || member.initializer === undefined) return undefined;
  seen.add(member);
  const held = writtenUnder(member.initializer);
  if (isArrowFunction(held) || isFunctionExpression(held)) {
    return { at: access, emitted, generic: false };
  }
  return heldAs(access, emitted, referenceOfExpression(held, member, seen), member);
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
    return ofConstant(at, decl, decl.name.text, seen);
  }
  if (!isPropertyAccessExpression(at)) return undefined;
  const root = isIdentifier(at.expression) ? declarationOf(at.expression) : undefined;
  if (root !== undefined && isClassDeclaration(root)) return ofClassMember(root, at, from, seen);
  const member = namespaceMemberOf(at);
  return member === undefined ? undefined : ofNamespaceMember(at, member, from, seen);
}

function ofNamespaceMember(
  at: PropertyAccessExpression,
  member: Node,
  from: Node,
  seen: Set<Node>,
): FunctionReference | undefined {
  if (isFunctionDeclaration(member)) return functionDeclared(at, member);
  if (!isVariableDeclaration(member) || !isIdentifier(member.name)) return undefined;
  if (member.end > from.pos || seen.has(member)) return undefined;
  seen.add(member);
  return ofConstant(at, member, member.name.text, seen);
}

function heldAs(
  at: FunctionReference['at'],
  emitted: string,
  held: FunctionReference | undefined,
  holder: ConstantSite,
): FunctionReference | undefined {
  if (held?.generic === true && contractType(holder) === undefined) return { ...held, at };
  return held && { at, emitted, generic: false };
}

function ofConstant(
  at: FunctionReference['at'],
  decl: VariableDeclaration,
  name: string,
  seen: Set<Node>,
): FunctionReference | undefined {
  const emitted = emittedNameOf(decl, name);
  const written = localFunctionOf(decl);
  if (written !== undefined) {
    const isTyped = contractType(decl) !== undefined;
    return { at, emitted, generic: !isTyped && written.typeParameters !== undefined };
  }
  if (decl.initializer === undefined) return undefined;
  return heldAs(at, emitted, referenceOfExpression(decl.initializer, decl, seen), decl);
}

export function referenceFromAnywhere(
  expr: Expression,
  decl: VariableDeclaration,
): FunctionReference | undefined {
  return referenceOfExpression(expr, decl.getSourceFile().endOfFileToken, new Set([decl]));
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
  const contract = contractType(decl);
  return contract !== undefined && functionTypeOf(contract) === undefined ? undefined : found;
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

const readsClassMember = (at: Node): boolean => {
  if (!isPropertyAccessExpression(at) || !isIdentifier(at.expression)) return false;
  const on = declarationOf(at.expression);
  return on !== undefined && isClassDeclaration(on);
};

export function needsMadeFunction(decl: ConstantSite): boolean {
  const walk = (at: Node): true | undefined =>
    isArrowFunction(at) || isFunctionExpression(at) || readsClassMember(at)
      ? true
      : at.forEachChild(walk);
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
