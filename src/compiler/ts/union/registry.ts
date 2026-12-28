// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import type { StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { u32T } from '../../../core/ir/types.js';
import { generatedTypeName, logicalTypeNameText } from '../generated-type-name.js';
import { logicalTypeKey } from '../optional/logical-type.js';

const PREFIX = '__union_';

interface UnionEntry {
  readonly members: readonly ShaderType[];
  readonly absence: number;
  readonly decl: StructDecl;
}

const UNIONS = new Map<string, UnionEntry>();

export const unionSlotName = (index: number): string => `m${String(index)}`;

export function unionStructName(members: readonly ShaderType[], absence = 0): string {
  const held = members.map(logicalTypeNameText);
  if ((absence & 2) !== 0) held.push('null');
  if ((absence & 1) !== 0) held.push('undefined');
  return generatedTypeName(PREFIX, held);
}

export function unionT(members: readonly ShaderType[], absence = 0): ShaderType {
  const name = unionStructName(members, absence);
  if (!UNIONS.has(name)) {
    UNIONS.set(name, {
      members,
      absence,
      decl: {
        name,
        fields: [
          { name: 'tag', type: u32T },
          ...members.map((type, i) => ({ name: unionSlotName(i), type })),
        ],
      },
    });
  }
  return { kind: 'struct', name };
}

export function unionMembers(t: ShaderType | undefined): readonly ShaderType[] | undefined {
  return t?.kind === 'struct' ? UNIONS.get(t.name)?.members : undefined;
}

export const unionAbsence = (t: ShaderType | undefined): number =>
  t?.kind === 'struct' ? (UNIONS.get(t.name)?.absence ?? 0) : 0;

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

export const isUnion = (t: ShaderType | undefined): boolean => unionMembers(t) !== undefined;

export function unionDeclOf(name: string): StructDecl | undefined {
  return UNIONS.get(name)?.decl;
}

export function unionTagOf(union: ShaderType, member: ShaderType): number {
  return (unionMembers(union) ?? []).findIndex((m) => logicalTypeKey(m) === logicalTypeKey(member));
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
