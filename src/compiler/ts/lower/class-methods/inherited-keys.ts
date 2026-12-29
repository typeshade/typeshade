import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { boolT, typeKey, u32T, type ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { keyFlow } from '../../key-flow.js';
import { keysOf, type KeySet } from '../../key-types.js';
import { optionalAbsence, optionalInner } from '../../optional/registry.js';
import { presentFlagOf, valueOf } from '../../optional/values.js';
import { unionMembers, unionSlotName } from '../../union/registry.js';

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

const lit = (type: ShaderType, value: number): Expr => ({ op: 'lit', type, value });

const sameIds = (from: ShaderType, to: ShaderType): boolean => keyFlow(from, to) !== 'other-ids';

function keyInIdsOf(value: Expr, keys: KeySet, wanted: KeySet, to: ShaderType): Expr {
  const ids = keys.map((k) => lit(to, wanted.indexOf(k)));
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

function inIdsOf(value: Expr, from: ShaderType, to: ShaderType): Expr {
  if (sameIds(from, to)) return value;
  const construct = (args: readonly Expr[]): Expr => ({ op: 'construct', type: to, args });
  const read = (field: string, type: ShaderType): Expr => ({
    op: 'member',
    type,
    base: value,
    field,
  });
  const [keys, wanted] = [keysOf(from), keysOf(to)];
  if (keys !== undefined && wanted !== undefined) return keyInIdsOf(value, keys, wanted, to);
  const [inner, wantedInner] = [optionalInner(from), optionalInner(to)];
  if (inner !== undefined && wantedInner !== undefined)
    return construct([
      inIdsOf(valueOf(value, inner), inner, wantedInner),
      presentFlagOf(value),
      ...(optionalAbsence(to) === 3 ? [read('isNull', boolT)] : []),
    ]);
  const [members, wantedMembers] = [unionMembers(from), unionMembers(to)];
  if (members !== undefined && wantedMembers !== undefined)
    return construct([
      read('tag', u32T),
      ...members.map((m, i) => inIdsOf(read(unionSlotName(i), m), m, wantedMembers[i]!)),
    ]);
  if (from.kind !== 'array' || to.kind !== 'array' || typeof from.size !== 'number') return value;
  const element = (i: number): Expr => ({
    op: 'index',
    type: from.elem,
    base: value,
    idx: lit(u32T, i),
  });
  return construct(
    Array.from({ length: from.size }, (_, i) => inIdsOf(element(i), from.elem, to.elem)),
  );
}

export function storeKeys(
  place: () => Expr,
  value: Expr,
  from: ShaderType,
  to: ShaderType,
): Stmt[] {
  const store = (expr: Expr): Stmt => ({ s: 'assign', target: place(), expr });
  if (sameIds(from, to)) return [store(value)];
  return value.op === 'lit'
    ? [store(inIdsOf(value, from, to))]
    : [store(value), store(inIdsOf(place(), from, to))];
}
