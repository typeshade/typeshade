import { SyntaxKind } from 'typescript/ast';
import type { ConstructorDeclaration, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isCallExpression,
  isFunctionLike,
  isIdentifier,
  isNewExpression,
  isReturnStatement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { structT } from '../../../../core/ir/types.js';
import { declaredFieldsOf } from '../../tagged/hierarchy.js';
import type { CollectedStruct } from '../../struct-model.js';
import type { SuperCtor } from '../../context.js';
import { newInstanceName } from '../../generic-structs.js';
import { newTargetOf } from '../new-target.js';
import { staticThisClass } from '../../class-names/static-this.js';
import type { MemberFunction } from './model.js';
import { ctorFnName, MISSING_HALF, superFnName, unparen } from './model.js';
import { ancestorsOf, superKey, eachSuperRef, superTargetOf } from './super-refs.js';
import { baseConstructedBy } from './base-constructors.js';

export function namesConstructed(
  sourceFile: SourceFile,
  structs: readonly CollectedStruct[],
  byName: ReadonlyMap<string, CollectedStruct>,
): Set<string> {
  const out = new Set<string>();
  const throughThis = new Set<string>();
  const walk = (n: Node): void => {
    const target = isNewExpression(n) ? newTargetOf(n, sourceFile) : undefined;
    if (isNewExpression(n) && target?.kind === 'class') {
      out.add(newInstanceName(n, target.flat, sourceFile) ?? target.flat);
    }
    if (isNewExpression(n) && n.expression.kind === SyntaxKind.ThisKeyword) {
      const cls = staticThisClass(n.expression)?.name?.text;
      if (cls !== undefined) {
        out.add(newInstanceName(n, cls, sourceFile) ?? cls);
        throughThis.add(cls);
      }
    }
    n.forEachChild(walk);
  };
  walk(sourceFile);
  for (const s of structs) {
    if (ancestorsOf(s.decl.name, byName).some((a) => throughThis.has(a.decl.name))) {
      out.add(s.decl.name);
    }
  }
  return out;
}

export function callsSuper(node: Node): boolean {
  if (isCallExpression(node) && node.expression.kind === SyntaxKind.SuperKeyword) return true;
  if (isFunctionLike(node) && !isArrowFunction(node)) return false;
  return node.forEachChild(callsSuper) ?? false;
}

export function returnsBuiltThis(node: MemberFunction): boolean {
  const isNewThis = (e: Expression): boolean => {
    const x = unparen(e);
    return isNewExpression(x) && x.expression.kind === SyntaxKind.ThisKeyword;
  };
  const built = new Set<string>();
  let returns = 0;
  let others = 0;
  const walk = (n: Node): void => {
    if (isFunctionLike(n) && !isArrowFunction(n)) return;
    if (
      isVariableDeclaration(n) &&
      isIdentifier(n.name) &&
      n.initializer !== undefined &&
      isNewThis(n.initializer)
    ) {
      built.add(n.name.text);
    }
    if (isReturnStatement(n)) {
      returns++;
      const e = n.expression !== undefined ? unparen(n.expression) : undefined;
      if (!(e !== undefined && (isNewThis(e) || (isIdentifier(e) && built.has(e.text))))) {
        others++;
      }
    }
    n.forEachChild(walk);
  };
  if (node.body !== undefined) node.body.forEachChild(walk);
  return returns > 0 && others === 0;
}

export function ctorSuperMethods(
  struct: CollectedStruct,
  declaredIn: string,
  byName: ReadonlyMap<string, CollectedStruct>,
  ctor: ConstructorDeclaration | undefined,
): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  if (!ctor?.body) return out;
  eachSuperRef(ctor.body, (ref) => {
    const found = superTargetOf(struct.decl.name, declaredIn, ctor.parent, ref, byName);
    if (found === MISSING_HALF) out.set(superKey(ref), MISSING_HALF);
    else if (found !== undefined && 'fnName' in found) out.set(superKey(ref), found.fnName);
  });
  return out;
}

export function superCtorOf(
  owner: CollectedStruct,
  byName: ReadonlyMap<string, CollectedStruct>,
  target?: { readonly name: string; readonly specialized: ReadonlySet<string> },
): SuperCtor | undefined {
  const base = baseConstructedBy(owner, byName);
  if (base === undefined) return undefined;
  const name = base.decl.name;
  return target?.specialized.has(name) === true
    ? {
        fn: baseCtorFnName(target.name, name),
        type: structT(target.name),
        fields: declaredFieldsOf(byName.get(target.name)!),
      }
    : { fn: ctorFnName(name), type: structT(name), fields: declaredFieldsOf(base) };
}

export const baseCtorFnName = (target: string, base: string): string =>
  superFnName(target, base, 'new');
