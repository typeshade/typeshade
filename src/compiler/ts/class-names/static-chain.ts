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
  PropertyDeclaration,
} from 'typescript/ast';
import {
  isCallExpression,
  isClassDeclaration,
  isClassLikeDeclaration,
  isIdentifier,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { declarationOf } from '../lower/closures.js';
import { namespaceMemberOf } from '../file-function.js';
import { mixinClassOf } from '../mixins.js';
import { nodeRunTable } from '../source-file/run-state.js';
import { heritageTarget } from '../syntax/heritage-target.js';
import { isStaticMember } from './member-modifiers.js';
import { writtenMemberName } from './member-names.js';
import { isAccessorKind, nearestIn, staticsIn } from './static-member.js';

type Target = Expression | EntityName;

const baseTarget = (cls: ClassLikeDeclaration): Target | undefined => {
  const base = cls.heritageClauses?.find((c) => c.token === SyntaxKind.ExtendsKeyword)?.types[0];
  return base && heritageTarget(base);
};

const named = (target: Target): Node | undefined =>
  isIdentifier(target)
    ? declarationOf(target)
    : isPropertyAccessExpression(target)
      ? namespaceMemberOf(target)
      : undefined;

function mixinBase(body: ClassLikeDeclaration, call: CallExpression): Target | undefined {
  const target = baseTarget(body);
  const decl = target && named(target);
  return decl !== undefined && isParameterDeclaration(decl) ? call.arguments[0] : target;
}

function addBodies(target: Target | undefined, into: ClassLikeDeclaration[]): void {
  if (target === undefined) return;
  if (isCallExpression(target)) {
    const body = mixinClassOf(target);
    if (body === undefined || into.includes(body)) return;
    into.push(body);
    addBodies(mixinBase(body, target), into);
    return;
  }
  const decl = named(target);
  if (decl === undefined) return;
  if (isVariableDeclaration(decl)) {
    if (decl.initializer !== undefined && isCallExpression(decl.initializer)) {
      addBodies(decl.initializer, into);
    }
    return;
  }
  if (!isClassLikeDeclaration(decl) || into.includes(decl)) return;
  into.push(decl);
  addBodies(baseTarget(decl), into);
}

const chains = nodeRunTable<ClassLikeDeclaration, readonly ClassLikeDeclaration[]>();

export function staticBodies(cls: ClassLikeDeclaration): readonly ClassLikeDeclaration[] {
  const had = chains.get(cls);
  if (had !== undefined) return had;
  const out: ClassLikeDeclaration[] = [cls];
  addBodies(baseTarget(cls), out);
  chains.set(cls, out);
  return out;
}

export const classHolding = (
  bodies: readonly ClassLikeDeclaration[],
  body: ClassLikeDeclaration,
): ClassDeclaration | undefined =>
  bodies
    .slice(0, bodies.indexOf(body) + 1)
    .reverse()
    .find(isClassDeclaration);

export function staticFieldsOf(cls: ClassDeclaration): readonly PropertyDeclaration[] {
  const bodies = staticBodies(cls);
  const end = bodies.findIndex((b, i) => i > 0 && isClassDeclaration(b));
  const own = bodies.slice(0, end < 0 ? bodies.length : end);
  const isHidden = (at: number, written: string | undefined): boolean =>
    written === undefined ||
    own.slice(0, at).some((nearer) => staticsIn(nearer, written).length > 0);
  return own
    .map((body, at) =>
      body.members.filter(
        (m): m is PropertyDeclaration =>
          isPropertyDeclaration(m) &&
          isStaticMember(m) &&
          (at === 0 || !isHidden(at, writtenMemberName(m.name))),
      ),
    )
    .reverse()
    .flat();
}

export function readsInheritedAccessor(access: PropertyAccessExpression): boolean {
  const cls = named(access.expression);
  return (
    cls !== undefined &&
    isClassDeclaration(cls) &&
    isAccessorKind(nearestIn(staticBodies(cls), access.name.text)?.kind)
  );
}

export const readsNamespaceMember = (access: PropertyAccessExpression): boolean =>
  namespaceMemberOf(access) !== undefined && !readsInheritedAccessor(access);
