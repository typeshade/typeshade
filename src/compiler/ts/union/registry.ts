// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import type { Expr, StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey, u32T } from '../../../core/ir/types.js';
import { generatedTypeName, logicalTypeNameText } from '../generated-type-name.js';
import { runTable } from '../type-names/run-table.js';
import { logicalTypeKey } from '../optional/logical-type.js';
import { identityKey, LOGICAL_UNION, type UnionType } from '../optional/logical-key.js';
import { byNameAlone } from '../function-values/registry.js';

const PREFIX = '__union_';

interface UnionEntry {
  readonly key: string;
  readonly members: readonly ShaderType[];
  readonly absence: number;
  readonly decl: StructDecl;
}

const UNIONS = runTable<UnionEntry>(true);

export const unionSlotName = (index: number): string => `m${String(index)}`;

export function unionStructName(members: readonly ShaderType[], absence = 0): string {
  const held = members.map(logicalTypeNameText);
  if ((absence & 2) !== 0) held.push('null');
  if ((absence & 1) !== 0) held.push('undefined');
  return generatedTypeName(PREFIX, held);
}

function withoutKeys(t: ShaderType): ShaderType {
  return t.kind === 'array' ? { ...t, elem: withoutKeys(t.elem) } : { ...t };
}

function inOneOrder(written: readonly ShaderType[]): readonly ShaderType[] {
  const alike = new Map<string, ShaderType[]>();
  for (const m of written)
    alike.set(logicalTypeKey(m), [...(alike.get(logicalTypeKey(m)) ?? []), m]);
  for (const group of alike.values())
    group.sort((a, b) => (identityKey(a) < identityKey(b) ? -1 : 1));
  return written.map((m) => alike.get(logicalTypeKey(m))!.shift()!);
}

export function unionT(written: readonly ShaderType[], absence = 0): ShaderType {
  const members = inOneOrder(written);
  const held = members.map((m) => withoutKeys(byNameAlone(m)));
  const key = JSON.stringify([...held.map((m) => `${m.kind} ${typeKey(m)}`), absence]);
  const name = UNIONS.add(unionStructName(members, absence), key, (own) => ({
    key,
    members: held,
    absence,
    decl: {
      name: own,
      fields: [
        { name: 'tag', type: u32T },
        ...held.map((type, i) => ({ name: unionSlotName(i), type })),
      ],
    },
  }));
  const readByName =
    UNIONS.isFirst(name, key) &&
    members.every((m) => byNameAlone(m) === m && identityKey(m) === typeKey(m));
  if (readByName) return { kind: 'struct', name };
  return { kind: 'struct', name, [LOGICAL_UNION]: { members, absence } } as UnionType;
}

export function unionMembers(t: ShaderType | undefined): readonly ShaderType[] | undefined {
  if (t?.kind !== 'struct') return undefined;
  return (t as UnionType)[LOGICAL_UNION]?.members ?? UNIONS.get(t.name)?.members;
}

export const unionAbsence = (t: ShaderType | undefined): number =>
  t?.kind === 'struct'
    ? (((t as UnionType)[LOGICAL_UNION] ?? UNIONS.get(t.name))?.absence ?? 0)
    : 0;

const popCount = (mask: number): number => (mask & 1) + ((mask >> 1) & 1);

export const unionTagCount = (t: ShaderType | undefined): number =>
  (unionMembers(t)?.length ?? 0) + popCount(unionAbsence(t));

export function absentTagOf(union: ShaderType, kind: 'undefined' | 'null'): number | undefined {
  const absence = unionAbsence(union);
  const bit = kind === 'undefined' ? 1 : 2;
  if ((absence & bit) === 0) return undefined;
  const base = unionMembers(union)!.length;
  return kind === 'undefined' ? base : base + (absence & 1);
}

export function startTagOf(union: ShaderType): Expr | undefined {
  const tag = absentTagOf(union, 'undefined');
  return tag === undefined ? undefined : { op: 'lit', type: u32T, value: tag };
}

export const isUnion = (t: ShaderType | undefined): boolean => unionMembers(t) !== undefined;

export function unionDeclOf(name: string): StructDecl | undefined {
  return UNIONS.get(name)?.decl;
}

export function mayBeUnionMember(t: ShaderType): boolean {
  switch (t.kind) {
    case 'scalar':
    case 'f64':
    case 'vec64':
    case 'vec':
    case 'mat':
      return true;
    case 'array':
      return t.size !== undefined;
    case 'struct':
      return true;
    default:
      return false;
  }
}

export function collectUnionNames(t: ShaderType, out: Set<string>): void {
  if (t.kind === 'struct' && UNIONS.has(t.name)) {
    for (const m of UNIONS.get(t.name)!.members) collectUnionNames(m, out);
    out.add(t.name);
  } else if (t.kind === 'array') collectUnionNames(t.elem, out);
}
