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

export type TagSet = bigint;

export const NO_TAG: TagSet = 0n;

export const EVERY_TAG: TagSet = -1n;

export const onlyTag = (tag: number | undefined): TagSet =>
  tag === undefined ? NO_TAG : 1n << BigInt(tag);

export const holdsTag = (tags: TagSet, tag: number): boolean => (tags & onlyTag(tag)) !== NO_TAG;

export const fullMask = (count: number): TagSet => onlyTag(count) - 1n;

export const tagsOf = (mask: TagSet, count: number): number[] =>
  Array.from({ length: count }, (_, i) => i).filter((i) => holdsTag(mask, i));

export function maskWhere(
  members: readonly ShaderType[],
  accepts: (member: ShaderType) => boolean,
): TagSet {
  return members.reduce((mask, m, i) => (accepts(m) ? mask | onlyTag(i) : mask), NO_TAG);
}

export const typeofMask = (members: readonly ShaderType[], word: string): TagSet =>
  maskWhere(members, (m) => typeofClassOf(m) === word);

export function hasOneNumber(members: readonly ShaderType[]): boolean {
  const classes = members.map((m) =>
    m.kind === 'struct' || typeofClassOf(m) !== 'object' ? typeofClassOf(m) : 'vector',
  );
  return classes.filter((c) => c === 'number').length === 1 && !classes.includes('vector');
}
