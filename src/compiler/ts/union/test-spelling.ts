// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey } from '../../../core/ir/types.js';
import { typeofClassOf } from './classes.js';
import { isFunctionValue } from '../function-values/registry.js';

export interface Spelling {
  readonly isClass: (structName: string) => boolean;
  readonly discriminant: (
    structName: string,
  ) => { readonly name: string; readonly key: string } | undefined;
}

export function memberTest(
  members: readonly ShaderType[],
  member: ShaderType,
  name: string,
  spelling: Spelling,
  nullable = false,
): string | undefined {
  if (member.kind === 'struct' && spelling.isClass(member.name))
    return `${name} instanceof ${member.name}`;
  if (member.kind === 'struct' && !isFunctionValue(member)) {
    const field = spelling.discriminant(member.name);
    return field === undefined ? undefined : `${name}.${field.name} === "${field.key}"`;
  }
  const same = members.filter((m) => typeofClassOf(m) === typeofClassOf(member));
  if (same.length !== 1 || same.some((m) => m.kind === 'struct' && !isFunctionValue(m)))
    return undefined;
  if (nullable && typeofClassOf(member) === 'object') return undefined;
  return `typeof ${name} === "${typeofClassOf(member)}"`;
}

export const sameMember = (a: ShaderType, b: ShaderType): boolean => typeKey(a) === typeKey(b);
