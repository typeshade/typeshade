import type { FuncDecl } from '../../../core/ir/nodes.js';
import { structT, voidT } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';

export function fieldGetter(
  cls: string,
  member: string,
  scope: LoweringScope,
): FuncDecl | undefined {
  const type = scope.fieldType(cls, member);
  if (type === undefined) return undefined;
  return scope.buildFunction(
    `field-getter:${cls}:${member}`,
    `${cls}_get_${member}`,
    `${cls}.${member}`,
    [],
    (name) => ({
      name,
      params: [{ name: 'self', type: structT(cls) }],
      ret: type,
      body: [
        {
          s: 'return',
          expr: {
            op: 'member',
            type,
            field: member,
            base: { op: 'param', name: 'self', type: structT(cls) },
          },
        },
      ],
    }),
  );
}

export function fieldSetter(
  cls: string,
  member: string,
  scope: LoweringScope,
): FuncDecl | undefined {
  const type = scope.fieldType(cls, member);
  if (type === undefined) return undefined;
  const self = structT(cls);
  return scope.buildFunction(
    `field-setter:${cls}:${member}`,
    `${cls}_set_${member}`,
    `${cls}.${member}`,
    [],
    (name) => ({
      name,
      params: [
        { name: 'self', type: self, mode: 'inout' },
        { name: 'value', type },
      ],
      ret: voidT,
      body: [
        {
          s: 'assign',
          target: {
            op: 'member',
            type,
            field: member,
            base: { op: 'varref', type: self, name: 'self' },
          },
          expr: { op: 'param', name: 'value', type },
        },
      ],
    }),
  );
}
