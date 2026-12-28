// Implements: Rule 8.13 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  ClassDeclaration,
  ClassLikeDeclaration,
  EntityName,
  Expression,
  Node,
  PropertyAccessExpression,
} from 'typescript/ast';
import {
  isCallExpression,
  isClassDeclaration,
  isClassLikeDeclaration,
  isIdentifier,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { declarationOf } from '../lower/closures.js';
import { namespaceMemberOf } from '../file-function.js';
import { mixinClassOf } from '../mixins.js';
import { nodeRunTable } from '../source-file/run-state.js';
import { heritageTarget } from '../syntax/heritage-target.js';
import { isAccessorKind, nearestIn } from './static-member.js';

type Target = Expression | EntityName;

interface Applied {
  readonly body: ClassLikeDeclaration;
  readonly call?: CallExpression;
}

const baseTarget = (cls: ClassLikeDeclaration): Target | undefined => {
  const base = cls.heritageClauses?.find((c) => c.token === SyntaxKind.ExtendsKeyword)?.types[0];
  return base && heritageTarget(base);
};

export const classNamed = (target: Target): Node | undefined =>
  isIdentifier(target)
    ? declarationOf(target)
    : isPropertyAccessExpression(target)
      ? namespaceMemberOf(target)
      : undefined;

function mixinBase(body: ClassLikeDeclaration, call: CallExpression): Target | undefined {
  const target = baseTarget(body);
  const decl = target && classNamed(target);
  return decl !== undefined && isParameterDeclaration(decl) ? call.arguments[0] : target;
}

function addBodies(target: Target | undefined, into: Applied[]): void {
  if (target === undefined) return;
  if (isCallExpression(target)) {
    const body = mixinClassOf(target);
    if (body === undefined || into.some((a) => a.body === body)) return;
    into.push({ body, call: target });
    addBodies(mixinBase(body, target), into);
    return;
  }
  const decl = classNamed(target);
  if (decl === undefined) return;
  if (isVariableDeclaration(decl)) {
    if (decl.initializer !== undefined && isCallExpression(decl.initializer)) {
      addBodies(decl.initializer, into);
    }
    return;
  }
  if (!isClassLikeDeclaration(decl) || into.some((a) => a.body === decl)) return;
  into.push({ body: decl });
  addBodies(baseTarget(decl), into);
}

interface Chain {
  readonly applied: readonly Applied[];
  readonly bodies: readonly ClassLikeDeclaration[];
}

const chains = nodeRunTable<ClassLikeDeclaration, Chain>();

function chainOf(cls: ClassLikeDeclaration): Chain {
  const had = chains.get(cls);
  if (had !== undefined) return had;
  const applied: Applied[] = [{ body: cls }];
  addBodies(baseTarget(cls), applied);
  const chain = { applied, bodies: applied.map((a) => a.body) };
  chains.set(cls, chain);
  return chain;
}

export const staticBodies = (cls: ClassLikeDeclaration): readonly ClassLikeDeclaration[] =>
  chainOf(cls).bodies;

export const applicationHolding = (
  cls: ClassLikeDeclaration | undefined,
  body: Node,
): CallExpression | undefined => cls && chainOf(cls).applied.find((a) => a.body === body)?.call;

export const classHolding = (
  bodies: readonly ClassLikeDeclaration[],
  body: ClassLikeDeclaration,
): ClassDeclaration | undefined =>
  bodies
    .slice(0, bodies.indexOf(body) + 1)
    .reverse()
    .find(isClassDeclaration);

export function readsInheritedAccessor(access: PropertyAccessExpression): boolean {
  const cls = classNamed(access.expression);
  return (
    cls !== undefined &&
    isClassDeclaration(cls) &&
    isAccessorKind(nearestIn(staticBodies(cls), access.name.text)?.kind)
  );
}

export const readsNamespaceMember = (access: PropertyAccessExpression): boolean =>
  namespaceMemberOf(access) !== undefined && !readsInheritedAccessor(access);
