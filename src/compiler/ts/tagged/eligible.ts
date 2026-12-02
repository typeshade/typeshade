import type ts from 'typescript';
import type { LoweringScope } from '../context.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { classFunctionOf } from '../lower/class-methods/model.js';
import { projectedWrites } from '../class-upcasts.js';
import { hierarchyOf } from './hierarchy.js';

export function tagEligible(
  base: string,
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
): boolean {
  const origins = scope.classOrigins();
  const names = hierarchyOf(base, origins);
  if (names.length < 2) return false;
  const members = origins.filter((s) => names.includes(s.decl.name));
  if (
    members.some(
      (s) =>
        s.spelling !== 'class' || s.binding !== undefined || (s.members?.accessors.length ?? 0) > 0,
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
      (f.mutates || f.returnsThis === true || f.takesFunctions !== undefined),
  );
  if (bad) return false;
  const fields = new Set(members.flatMap((s) => s.decl.fields.map((f) => f.name)));
  return !projectedWrites(base, fields, scope, sourceFile);
}
