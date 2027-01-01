import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { typeKey, type ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { inIdsOf } from '../../key-convert.js';
import { keyFlow } from '../../key-flow.js';

export function storedTypeOf(
  owner: ShaderType,
  field: { readonly name: string; readonly type: ShaderType },
  scope: LoweringScope,
): ShaderType {
  const stored =
    owner.kind === 'struct'
      ? scope.structByName(owner.name)?.fields.find((f) => f.name === field.name)?.type
      : undefined;
  if (stored === undefined || typeKey(stored) !== typeKey(field.type)) return field.type;
  return keyFlow(field.type, stored) === 'other-ids' ? stored : field.type;
}

export function storeKeys(
  place: () => Expr,
  value: Expr,
  from: ShaderType,
  to: ShaderType,
): Stmt[] {
  const store = (expr: Expr): Stmt => ({ s: 'assign', target: place(), expr });
  if (keyFlow(from, to) !== 'other-ids') return [store(value)];
  return value.op === 'lit'
    ? [store(inIdsOf(value, from, to))]
    : [store(value), store(inIdsOf(place(), from, to))];
}
