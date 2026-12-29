import type { Expr } from '../../../../core/ir/nodes.js';
import { boolT, typeKey, u32T, type ShaderType } from '../../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { keyFlow } from '../../key-flow.js';
import { keysOf, type KeySet } from '../../key-types.js';
import { optionalAbsence, optionalInner } from '../../optional/registry.js';
import { presentFlagOf, valueOf } from '../../optional/values.js';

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

const id = (value: number, type: ShaderType): Expr => ({ op: 'lit', type, value });

const construct = (type: ShaderType, args: readonly Expr[]): Expr => ({
  op: 'construct',
  type,
  args,
});

function keyInIdsOf(value: Expr, keys: KeySet, wanted: KeySet, to: ShaderType): Expr {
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

export function inIdsOf(value: Expr, from: ShaderType, to: ShaderType): Expr {
  if (from === to || keyFlow(from, to) !== 'other-ids') return value;
  const [keys, wanted] = [keysOf(from), keysOf(to)];
  if (keys !== undefined && wanted !== undefined) return keyInIdsOf(value, keys, wanted, to);
  const [inner, wantedInner] = [optionalInner(from), optionalInner(to)];
  if (inner !== undefined && wantedInner !== undefined)
    return construct(to, [
      inIdsOf(valueOf(value, inner), inner, wantedInner),
      presentFlagOf(value),
      ...(optionalAbsence(to) === 3
        ? [{ op: 'member', type: boolT, base: value, field: 'isNull' } as const]
        : []),
    ]);
  if (from.kind === 'array' && to.kind === 'array' && typeof from.size === 'number') {
    const elementAt = (i: number): Expr => ({
      op: 'index',
      type: from.elem,
      base: value,
      idx: { op: 'lit', type: u32T, value: i },
    });
    return construct(
      to,
      Array.from({ length: from.size }, (_, i) => inIdsOf(elementAt(i), from.elem, to.elem)),
    );
  }
  throw new Error(`No conversion of the ids of ${authorTypeText(from)}.`);
}
