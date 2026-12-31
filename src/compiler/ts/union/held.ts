// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { ShaderType } from '../../../core/ir/types.js';
import { maskWhere, type TagSet } from './classes.js';

export interface FieldKeys {
  readonly keys: readonly string[];
  readonly read: 'always-a-key' | 'may-hold-no-key' | 'only-in-its-member';
}

export interface Reading {
  readonly members: readonly ShaderType[];
  readonly count: number;
  readonly undefinedTag: number | undefined;
  readonly nullTag: number | undefined;
  readonly extendsStruct: (derived: string, base: string) => boolean;
  readonly keysOfField: (struct: string, field: string) => FieldKeys | undefined;
}

export interface Held {
  readonly may: TagSet;
  readonly sure: TagSet;
}

const keysIn = (m: ShaderType, field: string, reading: Reading) =>
  m.kind === 'struct' ? reading.keysOfField(m.name, field) : undefined;

export const isTestable = (field: string, values: readonly string[], reading: Reading): boolean =>
  !reading.members.some((m) => {
    const held = keysIn(m, field, reading);
    return held?.read === 'only-in-its-member' && held.keys.some((k) => values.includes(k));
  });

export const heldByKeys = (field: string, values: readonly string[], reading: Reading): Held => ({
  may: maskWhere(
    reading.members,
    (m) => keysIn(m, field, reading)?.keys.some((k) => values.includes(k)) === true,
  ),
  sure: maskWhere(reading.members, (m) => {
    const held = keysIn(m, field, reading);
    return held?.read === 'always-a-key' && held.keys.every((k) => values.includes(k));
  }),
});
