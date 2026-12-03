import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey } from '../../../core/ir/types.js';
import { typeofClassOf } from './classes.js';

export function memberTest(
  members: readonly ShaderType[],
  member: ShaderType,
  name: string,
  isClass: (structName: string) => boolean,
): string | undefined {
  if (member.kind === 'struct' && isClass(member.name)) return `${name} instanceof ${member.name}`;
  if (member.kind === 'struct') return undefined;
  const same = members.filter((m) => typeofClassOf(m) === typeofClassOf(member));
  if (same.length !== 1 || same.some((m) => m.kind === 'struct')) return undefined;
  return `typeof ${name} === "${typeofClassOf(member)}"`;
}

export const sameMember = (a: ShaderType, b: ShaderType): boolean => typeKey(a) === typeKey(b);
