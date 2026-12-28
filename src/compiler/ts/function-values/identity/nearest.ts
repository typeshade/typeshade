// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import { NodeFlags, SyntaxKind, type Expression, type Node } from 'typescript/ast';
import type {
  ClassLikeDeclaration,
  MethodDeclaration,
  PropertyAccessExpression,
} from 'typescript/ast';
import {
  isArrowFunction,
  isClassLikeDeclaration,
  isDecorator,
  isEnumDeclaration,
  isExpressionWithTypeArguments,
  isFunctionDeclaration,
  isFunctionExpression,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isModuleDeclaration,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isSetAccessorDeclaration,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { writtenMemberName } from '../../class-names/member-names.js';
import { namespaceBeside, valueDeclaredIn } from '../../declared-name.js';
import { declarationNamed, functionAround } from '../../lower/closures.js';
import { unwrapped } from './unwrapped.js';

type NamedMember = Pick<MethodDeclaration, 'name'>;

export type ThisClass = () => ClassLikeDeclaration | undefined;

export type Member =
  | { readonly kind: 'function'; readonly at: Node; readonly node: Node }
  | { readonly kind: 'accessor' | 'hidden' | 'private'; readonly at?: Node };

function baseOf(cls: ClassLikeDeclaration): ClassLikeDeclaration | undefined {
  const base = cls.heritageClauses
    ?.filter((c) => c.token === SyntaxKind.ExtendsKeyword)
    .flatMap((c) => [...c.types])
    .find(isExpressionWithTypeArguments);
  if (base === undefined || !isIdentifier(base.expression)) return undefined;
  const above = declarationNamed(base.expression.text, base.expression);
  return above && isClassLikeDeclaration(above) ? above : undefined;
}

function exported(ns: Node, name: string, seen: Set<Node>): Member | undefined {
  const at = valueDeclaredIn(ns, name);
  if (at === undefined) return undefined;
  const node = functionAt(at, seen);
  return node && { kind: 'function', at, node };
}

function staticOf(
  cls: ClassLikeDeclaration,
  name: string,
  seen: Set<Node>,
): Member | 'undeclared' | undefined {
  if (seen.has(cls)) return 'undeclared';
  seen.add(cls);
  const own = cls.members.filter((m) => {
    const written = (m as unknown as Partial<NamedMember>).name;
    return isStaticMember(m) && written !== undefined && writtenMemberName(written) === name;
  });
  const accessor = own.find((m) => isGetAccessorDeclaration(m) || isSetAccessorDeclaration(m));
  const base = baseOf(cls);
  const above = (): Member | 'undeclared' | undefined =>
    base === undefined ? 'undeclared' : staticOf(base, name, seen);
  if (accessor !== undefined) {
    const gives = own.some(isGetAccessorDeclaration) && above() === 'undeclared';
    return gives ? undefined : { kind: 'accessor', at: accessor };
  }
  const method = own.find((m) => isMethodDeclaration(m) && m.body !== undefined);
  if (method !== undefined) return { kind: 'function', at: method, node: method };
  const field = own.find(isPropertyDeclaration);
  if (field !== undefined) {
    const node = field.initializer && constantFunction(field.initializer, seen);
    if (node !== undefined) return { kind: 'function', at: field, node };
    return above() === 'undeclared' ? undefined : { kind: 'hidden', at: field };
  }
  const merged =
    cls.kind === SyntaxKind.ClassDeclaration ? namespaceBeside(cls as never) : undefined;
  if (merged !== undefined && valueDeclaredIn(merged, name) !== undefined) {
    return exported(merged, name, seen) ?? { kind: 'hidden' };
  }
  const found = above();
  if (name.startsWith('#') && found !== 'undeclared') return { kind: 'private', at: cls };
  return found;
}

function memberOf(on: Expression, name: string, self: ThisClass, seen: Set<Node>) {
  if (on.kind === SyntaxKind.ThisKeyword) {
    const cls = self();
    return cls && staticOf(cls, name, seen);
  }
  if (on.kind === SyntaxKind.SuperKeyword) {
    let at: Node | undefined = on.parent;
    while (at !== undefined && !isClassLikeDeclaration(at)) at = at.parent;
    const base = at && baseOf(at);
    return base && staticOf(base, name, seen);
  }
  const owner = ownerOf(on, self, seen);
  if (owner === undefined) return undefined;
  if (isModuleDeclaration(owner)) return exported(owner, name, seen);
  return isClassLikeDeclaration(owner) ? staticOf(owner, name, seen) : undefined;
}

function ownerOf(on: Expression, self: ThisClass, seen: Set<Node>): Node | undefined {
  if (isPropertyAccessExpression(on)) {
    const inner = memberRead(on, self, seen);
    const at = inner?.at;
    if (at !== undefined) return at;
    const outer = ownerOf(on.expression, self, seen);
    return outer && valueDeclaredIn(outer, on.name.text);
  }
  if (!isIdentifier(on)) return undefined;
  const found = declarationNamed(on.text, on);
  if (found === undefined) return undefined;
  return isFunctionDeclaration(found) || isEnumDeclaration(found) ? namespaceBeside(found) : found;
}

export function memberRead(
  access: PropertyAccessExpression,
  self: ThisClass,
  seen: Set<Node> = new Set(),
): Member | undefined {
  const found = memberOf(access.expression, access.name.text, self, seen);
  return found === 'undeclared' ? undefined : found;
}

function functionAt(decl: Node, seen: Set<Node>): Node | undefined {
  if (seen.has(decl)) return undefined;
  seen.add(decl);
  if (isFunctionDeclaration(decl)) {
    return decl.body && !decl.modifiers?.some(isDecorator) ? decl : undefined;
  }
  if (!isVariableDeclaration(decl) || functionAround(decl) !== undefined) return undefined;
  const list = decl.parent;
  if (!isVariableDeclarationList(list) || (list.flags & NodeFlags.Const) === 0) return undefined;
  return decl.initializer && constantFunction(decl.initializer, seen);
}

function constantFunction(x: Expression, seen: Set<Node>): Node | undefined {
  const at = unwrapped(x);
  if (isArrowFunction(at) || isFunctionExpression(at)) return at;
  return declaredFunction(at, () => undefined, seen);
}

export function declaredFunction(
  x: Expression,
  self: ThisClass,
  seen: Set<Node> = new Set(),
): Node | undefined {
  if (isIdentifier(x)) {
    const decl = declarationNamed(x.text, x);
    return decl && functionAt(decl, seen);
  }
  if (!isPropertyAccessExpression(x)) return undefined;
  const found = memberRead(x, self, seen);
  return found?.kind === 'function' ? found.node : undefined;
}
