import type { SourceFile } from 'typescript/ast';
import { isSetAccessorDeclaration } from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { classFunctionOf } from '../lower/class-methods/model.js';
import { copiesByTypeOnly } from '../lower/class-methods/typed-copies.js';
import { projectedWrites } from '../class-upcasts.js';
import { hierarchyOf } from './hierarchy.js';

export function tagEligible(base: string, scope: LoweringScope): boolean {
  const origins = scope.classOrigins();
  const names = hierarchyOf(base, origins);
  if (names.length < 2) return false;
  const members = origins.filter((s) => names.includes(s.decl.name));
  if (
    members.some(
      (s) =>
        s.spelling !== 'class' ||
        s.binding !== undefined ||
        (s.members?.accessors.some((a) => isSetAccessorDeclaration(a)) ?? false),
    )
  )
    return false;
  const baseFields = scope.structByName(base)?.fields ?? [];
  const compatible = names.every((n) =>
    baseFields.every((f) => {
      const t = scope.fieldType(n, f.name);
      return t !== undefined && typeKey(t) === typeKey(f.type);
    }),
  );
  if (!compatible) return false;
  const functions = scope.allCallees().map(classFunctionOf);
  const bad = functions.some(
    (f) =>
      f !== undefined &&
      names.includes(f.struct.decl.name) &&
      (f.returnsThis === true || (f.takesFunctions !== undefined && !copiesByTypeOnly(f))),
  );
  return !bad;
}

export function hasWrites(base: string, scope: LoweringScope, sourceFile: SourceFile): boolean {
  const origins = scope.classOrigins();
  const names = hierarchyOf(base, origins);
  const members = origins.filter((s) => names.includes(s.decl.name));
  const mutating = scope
    .allCallees()
    .map(classFunctionOf)
    .some((f) => f?.mutates === true && names.includes(f.struct.decl.name));
  const fields = new Set(members.flatMap((s) => s.decl.fields.map((f) => f.name)));
  return mutating || projectedWrites(base, fields, scope, sourceFile);
}

export function isFreshObject(expr: Expr): boolean {
  if (expr.op === 'construct') return true;
  return (
    expr.op === 'call' &&
    expr.declRef !== undefined &&
    classFunctionOf(expr.declRef)?.kind === 'ctor'
  );
}

export function mayTag(
  expr: Expr,
  base: string,
  scope: LoweringScope,
  sourceFile: SourceFile,
): boolean {
  return isFreshObject(expr) || !hasWrites(base, scope, sourceFile);
}
