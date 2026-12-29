import { madeNamer } from '../../../../core/ir/marked-names.js';
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { boolT, i32T, typeKey, u32T, type ShaderType } from '../../../../core/ir/types.js';
import { irNameOf, type LoweringScope } from '../../context.js';
import { keyFlow } from '../../key-flow.js';
import { keysOf, type KeySet } from '../../key-types.js';
import { optionalInner } from '../../optional/registry.js';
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

function forEachElement(size: number, counter: string, body: (i: Expr) => Stmt[]): Stmt {
  const i: Expr = { op: 'varref', type: i32T, name: counter };
  return {
    s: 'for',
    init: { s: 'var', name: counter, type: i32T, init: lit(i32T, 0) },
    cond: { op: 'compare', type: boolT, cop: '<', a: i, b: lit(i32T, size) },
    update: {
      s: 'assign',
      target: i,
      expr: { op: 'binop', type: i32T, bop: '+', a: i, b: lit(i32T, 1) },
    },
    body: body(i),
  };
}

function rewriteIds(
  place: Expr,
  from: ShaderType,
  to: ShaderType,
  newCounter: () => string,
): Stmt[] {
  if (sameIds(from, to)) return [];
  const part = (field: string, inner: ShaderType, wanted: ShaderType): Stmt[] =>
    rewriteIds({ op: 'member', type: wanted, base: place, field }, inner, wanted, newCounter);
  const [keys, wanted] = [keysOf(from), keysOf(to)];
  if (keys !== undefined && wanted !== undefined)
    return [{ s: 'assign', target: place, expr: keyInIdsOf(place, keys, wanted, to) }];
  const [inner, wantedInner] = [optionalInner(from), optionalInner(to)];
  if (inner !== undefined && wantedInner !== undefined) return part('value', inner, wantedInner);
  const [members, wantedMembers] = [unionMembers(from), unionMembers(to)];
  if (members !== undefined && wantedMembers !== undefined)
    return members.flatMap((m, i) => part(unionSlotName(i), m, wantedMembers[i]!));
  if (from.kind !== 'array' || to.kind !== 'array' || typeof from.size !== 'number') return [];
  const [elem, wantedElem] = [from.elem, to.elem];
  return [
    forEachElement(from.size, newCounter(), (idx) =>
      rewriteIds({ op: 'index', type: wantedElem, base: place, idx }, elem, wantedElem, newCounter),
    ),
  ];
}

export function storeKeys(
  place: () => Expr,
  value: Expr,
  { from, to }: { readonly from: ShaderType; readonly to: ShaderType },
  scope: LoweringScope,
): Stmt[] {
  const [keys, wanted] = [keysOf(from), keysOf(to)];
  if (value.op === 'lit' && keys !== undefined && wanted !== undefined && !sameIds(from, to))
    return [{ s: 'assign', target: place(), expr: keyInIdsOf(value, keys, wanted, to) }];
  const fresh = madeNamer([]);
  scope.push();
  const rewritten = rewriteIds(place(), from, to, () =>
    irNameOf(scope.define({ kind: 'local', name: fresh('i'), type: i32T, mutable: true })),
  );
  scope.pop();
  return [{ s: 'assign', target: place(), expr: value }, ...rewritten];
}
