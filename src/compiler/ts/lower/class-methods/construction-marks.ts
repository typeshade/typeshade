import type { ClassLikeDeclaration, Node } from 'typescript/ast';
import { findAncestor, isClassLikeDeclaration } from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';

const initialized = new WeakMap<Expr, ClassLikeDeclaration | undefined>();
const superCopies = new WeakMap<Expr, FuncDecl>();

export function markInitializer(target: Expr, init: Node): Expr {
  initialized.set(target, findAncestor(init, isClassLikeDeclaration));
  return target;
}

export const isInitializer = (target: Expr): boolean => initialized.has(target);

export const initializedBy = (target: Expr): ClassLikeDeclaration | undefined =>
  initialized.get(target);

export function markSuperCopy(target: Expr, constructor: FuncDecl): Expr {
  superCopies.set(target, constructor);
  return target;
}

export const superCopyOf = (target: Expr): FuncDecl | undefined => superCopies.get(target);
