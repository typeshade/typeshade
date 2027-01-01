// Implements: Rule 4.1 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../core/ir/nodes.js';
import { boolT, u32T, type ShaderType } from '../../core/ir/types.js';
import type { LoweringScope } from './context.js';
import { keepsIds, keyFlow, keyFlowOfValue } from './key-flow.js';
import { keysOf, type KeySet } from './key-types.js';
import { identityKey } from './optional/logical-key.js';
import { logicalTypeKey } from './optional.js';
import { optionalAbsence, optionalInner } from './optional/registry.js';
import { presentFlagOf, valueOf } from './optional/values.js';
import { indexesOf, isPlace } from './place-chain.js';
import { unionMembers, unionSlotName } from './union/registry.js';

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

export function inIdsOf(value: Expr, from: ShaderType, to: ShaderType): Expr {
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

const isPureRead = (e: Expr): boolean =>
  isPlace(e) && indexesOf(e).every((i) => i.op === 'lit' || isPureRead(i));

export function inKeysOf(value: Expr, to: ShaderType, scope: LoweringScope): Expr | undefined {
  const from = value.type;
  if (logicalTypeKey(from) !== logicalTypeKey(to)) return undefined;
  const flow = keyFlowOfValue(from, to);
  if (keepsIds(flow) || (flow === 'none' && keepsIds(keyFlowOfValue(to, from)))) return value;
  if (flow === 'none') return undefined;
  if (value.op === 'lit' || isPureRead(value)) return inIdsOf(value, from, to);
  const helper = scope.buildFunction(
    `in-keys-of:${identityKey(from)}:${identityKey(to)}`,
    'in_keys_of',
    'a value in another set of keys',
    [],
    (name) => ({
      name,
      params: [{ name: 'value', type: from }],
      ret: to,
      body: [{ s: 'return', expr: inIdsOf({ op: 'param', name: 'value', type: from }, from, to) }],
    }),
  );
  return helper && { op: 'call', type: to, fn: helper.name, declRef: helper, args: [value] };
}
