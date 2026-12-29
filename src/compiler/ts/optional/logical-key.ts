import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey } from '../../../core/ir/types.js';
import { LOGICAL_OPTIONAL, type OptionalType } from './logical-type.js';
import { collectionKeyOf, keysOf, recordOf } from '../key-types.js';

export const LOGICAL_UNION = Symbol('logical union');
export type UnionType = ShaderType & {
  readonly [LOGICAL_UNION]?: { readonly members: readonly ShaderType[]; readonly absence: number };
};

const membersKey = (t: ShaderType): string => {
  const members = (t as UnionType)[LOGICAL_UNION]?.members ?? [];
  const keys = members.map(identityKey);
  return keys.every((key, i) => key === typeKey(members[i]!)) ? '' : JSON.stringify(keys);
};

export function identityKey(t: ShaderType): string {
  const logical = (t as OptionalType)[LOGICAL_OPTIONAL];
  if (logical !== undefined) {
    const inner = identityKey(logical.inner);
    return logical.absence === 1 && inner === typeKey(logical.inner)
      ? typeKey(t)
      : `${typeKey(t)}:${logical.absence}:${inner}`;
  }
  if (t.kind === 'array') {
    const size = t.size === undefined ? '' : `,${t.sizeOverride ?? t.size}`;
    const record = recordOf(t);
    const keys = record === undefined ? '' : `:${record.numeric === true}${listed(record.keys)}`;
    return `array<${identityKey(t.elem)}${size}>${keys}`;
  }
  if (t.kind === 'collection') {
    const value = t.value === undefined ? '' : identityKey(t.value);
    return `${typeKey(t)}${listed(keysOf(collectionKeyOf(t)))}${value}`;
  }
  return `${typeKey(t)}${listed(keysOf(t))}${membersKey(t)}`;
}

const listed = (values: readonly string[] | undefined): string =>
  values === undefined ? '' : JSON.stringify([...values].sort());
