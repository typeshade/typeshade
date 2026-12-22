import ts from 'typescript';
import { structT } from '../../../../core/ir/types.js';
import { declaredFieldsOf } from '../../tagged/hierarchy.js';
import type { CollectedStruct } from '../../struct-model.js';
import type { SuperCtor } from '../../context.js';
import { newInstanceName } from '../../generic-structs.js';
import { newTargetOf } from '../new-target.js';
import { staticThisClass } from '../../class-names/static-this.js';
import type { MemberFunction } from './model.js';
import { ctorFnName, MISSING_HALF, unparen } from './model.js';
import { ancestorsOf, superKey, eachSuperRef, superTargetOf } from './super-refs.js';
import { effectiveCtor } from './effective-members.js';

export function namesConstructed(
  sourceFile: ts.SourceFile,
  structs: readonly CollectedStruct[],
  byName: ReadonlyMap<string, CollectedStruct>,
): Set<string> {
  const out = new Set<string>();
  const throughThis = new Set<string>();
  const walk = (n: ts.Node): void => {
    const target = ts.isNewExpression(n) ? newTargetOf(n, sourceFile) : undefined;
    if (ts.isNewExpression(n) && target?.kind === 'class') {
      out.add(newInstanceName(n, target.flat, sourceFile) ?? target.flat);
    }
    if (ts.isNewExpression(n) && n.expression.kind === ts.SyntaxKind.ThisKeyword) {
      const cls = staticThisClass(n.expression)?.name?.text;
      if (cls !== undefined) {
        out.add(newInstanceName(n, cls, sourceFile) ?? cls);
        throughThis.add(cls);
      }
    }
    ts.forEachChild(n, walk);
  };
  walk(sourceFile);
  for (const s of structs) {
    if (ancestorsOf(s.decl.name, byName).some((a) => throughThis.has(a.decl.name))) {
      out.add(s.decl.name);
    }
  }
  return out;
}

export function callsSuper(node: ts.Node): boolean {
  if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.SuperKeyword) return true;
  if (ts.isFunctionLike(node) && !ts.isArrowFunction(node)) return false;
  return ts.forEachChild(node, callsSuper) ?? false;
}

export function returnsBuiltThis(node: MemberFunction): boolean {
  const isNewThis = (e: ts.Expression): boolean => {
    const x = unparen(e);
    return ts.isNewExpression(x) && x.expression.kind === ts.SyntaxKind.ThisKeyword;
  };
  const built = new Set<string>();
  let returns = 0;
  let others = 0;
  const walk = (n: ts.Node): void => {
    if (ts.isFunctionLike(n) && !ts.isArrowFunction(n)) return;
    if (
      ts.isVariableDeclaration(n) &&
      ts.isIdentifier(n.name) &&
      n.initializer !== undefined &&
      isNewThis(n.initializer)
    ) {
      built.add(n.name.text);
    }
    if (ts.isReturnStatement(n)) {
      returns++;
      const e = n.expression !== undefined ? unparen(n.expression) : undefined;
      if (!(e !== undefined && (isNewThis(e) || (ts.isIdentifier(e) && built.has(e.text))))) {
        others++;
      }
    }
    ts.forEachChild(n, walk);
  };
  if (node.body !== undefined) ts.forEachChild(node.body, walk);
  return returns > 0 && others === 0;
}

export function ctorSuperMethods(
  struct: CollectedStruct,
  declaredIn: string,
  byName: ReadonlyMap<string, CollectedStruct>,
  ctor: ts.ConstructorDeclaration | undefined,
): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  if (!ctor?.body) return out;
  eachSuperRef(ctor.body, (ref) => {
    const found = superTargetOf(struct.decl.name, declaredIn, ref, byName);
    if (found !== undefined && !(typeof found === 'object' && 'field' in found)) {
      out.set(superKey(ref), found === MISSING_HALF ? MISSING_HALF : found.fnName);
    }
  });
  return out;
}

export function superCtorOf(
  owner: CollectedStruct,
  byName: ReadonlyMap<string, CollectedStruct>,
): SuperCtor | undefined {
  for (const base of owner.bases ?? []) {
    const found = effectiveCtor(byName.get(base) ?? owner, byName);
    if (!found) continue;
    const filled = byName.get(base);
    if (!filled) continue;
    return { fn: ctorFnName(base), type: structT(base), fields: declaredFieldsOf(filled) };
  }
  return undefined;
}
