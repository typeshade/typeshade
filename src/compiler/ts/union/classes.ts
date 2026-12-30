// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey } from '../../../core/ir/types.js';
import { isFunctionValue } from '../function-values/registry.js';
import { keysOf } from '../key-types.js';

export type TypeofClass = 'number' | 'boolean' | 'string' | 'function' | 'object';

export const TYPEOF_WORDS: ReadonlySet<string> = new Set([
  'number',
  'boolean',
  'object',
  'string',
  'function',
  'undefined',
  'bigint',
  'symbol',
]);

export function typeofClassOf(member: ShaderType): TypeofClass {
  if (keysOf(member) !== undefined) return 'string';
  if (isFunctionValue(member)) return 'function';
  if (member.kind === 'f64') return 'number';
  if (member.kind === 'scalar') return typeKey(member) === 'bool' ? 'boolean' : 'number';
  return 'object';
}

export const fullMask = (count: number): number => (1 << count) - 1;

export const tagsOf = (mask: number, count: number): number[] =>
  Array.from({ length: count }, (_, i) => i).filter((i) => (mask & (1 << i)) !== 0);

export function maskWhere(
  members: readonly ShaderType[],
  accepts: (member: ShaderType) => boolean,
): number {
  return members.reduce((mask, m, i) => (accepts(m) ? mask | (1 << i) : mask), 0);
}

export const typeofMask = (members: readonly ShaderType[], word: string): number =>
  maskWhere(members, (m) => typeofClassOf(m) === word);

export function hasOneNumber(members: readonly ShaderType[]): boolean {
  const classes = members.map((m) =>
    m.kind === 'struct' || typeofClassOf(m) !== 'object' ? typeofClassOf(m) : 'vector',
  );
  return classes.filter((c) => c === 'number').length === 1 && !classes.includes('vector');
}
