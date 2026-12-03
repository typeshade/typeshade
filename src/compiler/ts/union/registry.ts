// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import type { StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey, u32T } from '../../../core/ir/types.js';

const PREFIX = '__union_';

interface UnionEntry {
  readonly members: readonly ShaderType[];
  readonly decl: StructDecl;
}

const UNIONS = new Map<string, UnionEntry>();

export const unionSlotName = (index: number): string => `m${String(index)}`;

export function unionStructName(members: readonly ShaderType[]): string {
  return `${PREFIX}${members
    .map((m) => (m.kind === 'struct' ? m.name : typeKey(m)))
    .join('_')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/_+$/, '')}`;
}

export function unionT(members: readonly ShaderType[]): ShaderType {
  const name = unionStructName(members);
  if (!UNIONS.has(name)) {
    UNIONS.set(name, {
      members,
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

export const isUnion = (t: ShaderType | undefined): boolean => unionMembers(t) !== undefined;

export function unionDeclOf(name: string): StructDecl | undefined {
  return UNIONS.get(name)?.decl;
}

export function unionTagOf(union: ShaderType, member: ShaderType): number {
  return (unionMembers(union) ?? []).findIndex((m) => typeKey(m) === typeKey(member));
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
