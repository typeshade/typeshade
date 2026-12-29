import type { Expr } from '../../../../core/ir/nodes.js';
import { u32T, type ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { keyFlow } from '../../key-flow.js';
import { keysOf } from '../../key-types.js';

export function storedTypeOf(
  owner: ShaderType,
  field: { readonly name: string; readonly type: ShaderType },
  scope: LoweringScope,
): ShaderType {
  const stored =
    owner.kind === 'struct'
      ? scope.structByName(owner.name)?.fields.find((f) => f.name === field.name)?.type
      : undefined;
  return stored !== undefined && keyFlow(field.type, stored) === 'other-ids' ? stored : field.type;
}

const id = (value: number, type: ShaderType): Expr => ({ op: 'lit', type, value });

export function inIdsOf(value: Expr, from: ShaderType, to: ShaderType): Expr {
  const [keys, wanted] = [keysOf(from), keysOf(to)];
  if (keys === undefined || wanted === undefined || from === to) return value;
  const ids = keys.map((k) => id(wanted.indexOf(k), to));
  if (value.op === 'lit') return ids[Number(value.value)]!;
  if (ids.length === 1) return ids[0]!;
  return {
    op: 'matchExpr',
    type: to,
    scrutinee: { ...value, type: u32T } as Expr,
    cases: ids.slice(0, -1).map((expr, from) => [from, expr] as const),
    default: ids.at(-1)!,
  };
}
