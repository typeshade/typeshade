// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import type { StructField } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { isObjectType } from '../../object-type.js';
import { declaredFieldsOf } from '../../tagged/hierarchy.js';

export function spreadFields(
  type: ShaderType,
  scope: LoweringScope,
): readonly StructField[] | undefined {
  const struct = type.kind === 'struct' ? scope.structByName(type.name) : undefined;
  if (struct === undefined) return undefined;
  const origin = scope.classOrigins().find((s) => s.decl.name === struct.name);
  return (origin === undefined ? struct.fields : declaredFieldsOf(origin)).filter(
    (f) =>
      scope.privateField(struct.name, f.name) === undefined &&
      scope.restrictedField(struct.name, f.name) === undefined,
  );
}

export const spreadObjects = (
  type: ShaderType,
  scope: LoweringScope,
): readonly string[] | undefined =>
  spreadFields(type, scope)
    ?.filter((f) => isObjectType(f.type))
    .map((f) => f.name);
