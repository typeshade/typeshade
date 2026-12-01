// Implements: Rule 4.1 (docs/language-design.md; traced in reqs/).
import type { ShaderType } from '../../core/ir/types.js';

export type KeySet = readonly string[];

const KEYS = new WeakMap<ShaderType, KeySet>();

const byCodeUnits = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function keyTypeT(members: readonly string[]): ShaderType {
  const t: ShaderType = { kind: 'scalar', scalar: 'u32' };
  KEYS.set(t, [...new Set(members)].sort(byCodeUnits));
  return t;
}

export const keysOf = (t: ShaderType | undefined): KeySet | undefined =>
  t === undefined ? undefined : KEYS.get(t);

export const sameKeys = (a: KeySet, b: KeySet): boolean =>
  a.length === b.length && a.every((k, i) => k === b[i]);

export const keyTypeText = (keys: KeySet): string => keys.map((k) => JSON.stringify(k)).join(' | ');

export interface RecordKeys {
  readonly key: ShaderType;
  readonly keys: KeySet;
  readonly numeric?: true;
}

const RECORDS = new WeakMap<ShaderType, RecordKeys>();

export function recordT(key: ShaderType, elem: ShaderType, values?: readonly number[]): ShaderType {
  const keys = values === undefined ? keysOf(key)! : values.map(String);
  const t: ShaderType = { kind: 'array', elem, size: keys.length };
  RECORDS.set(t, { key, keys, ...(values === undefined ? {} : { numeric: true }) });
  return t;
}

export const recordOf = (t: ShaderType | undefined): RecordKeys | undefined =>
  t === undefined ? undefined : RECORDS.get(t);

const COLLECTION_KEYS = new WeakMap<ShaderType, ShaderType>();
export function collectionKeyT(t: ShaderType, key: ShaderType): ShaderType {
  COLLECTION_KEYS.set(t, key);
  return t;
}
export const collectionKeyOf = (t: ShaderType): ShaderType | undefined => COLLECTION_KEYS.get(t);

const NUMERIC_DOMAINS = new WeakMap<ShaderType, () => readonly number[] | undefined>();
export function numericDomainT(
  t: ShaderType,
  domain: () => readonly number[] | undefined,
): ShaderType {
  const own = { ...t };
  NUMERIC_DOMAINS.set(own, domain);
  return own;
}
export const numericDomainOf = (t: ShaderType): readonly number[] | undefined =>
  NUMERIC_DOMAINS.get(t)?.();

export const recordKeyText = (rec: RecordKeys): string =>
  rec.numeric === true ? rec.keys.join(' | ') : keyTypeText(rec.keys);
