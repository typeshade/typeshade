import type { ClassLikeDeclaration } from 'typescript/ast';
import { findAncestor, isClassLikeDeclaration } from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import type { FieldInit } from '../../struct-model.js';

export interface InitializerSite {
  readonly owner: string | undefined;
  readonly body: ClassLikeDeclaration | undefined;
}

const initialized = new WeakMap<Expr, InitializerSite>();
const superCopies = new WeakMap<Expr, FuncDecl>();

export function markInitializer(target: Expr, { init, owner }: FieldInit): Expr {
  initialized.set(target, { owner, body: findAncestor(init, isClassLikeDeclaration) });
  return target;
}

export const initializerSiteOf = (target: Expr): InitializerSite | undefined =>
  initialized.get(target);

export function markSuperCopy(target: Expr, constructor: FuncDecl): Expr {
  superCopies.set(target, constructor);
  return target;
}

export const superCopyOf = (target: Expr): FuncDecl | undefined => superCopies.get(target);
