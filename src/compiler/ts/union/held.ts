// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { ShaderType } from '../../../core/ir/types.js';
import { maskWhere } from './classes.js';

export interface Reading {
  readonly members: readonly ShaderType[];
  readonly count: number;
  readonly undefinedTag: number | undefined;
  readonly nullTag: number | undefined;
  readonly extendsStruct: (derived: string, base: string) => boolean;
  readonly keysOfField: (struct: string, field: string) => readonly string[] | undefined;
}

export interface Held {
  readonly may: number;
  readonly sure: number;
}

const keysIn = (m: ShaderType, field: string, reading: Reading): readonly string[] | undefined =>
  m.kind === 'struct' ? reading.keysOfField(m.name, field) : undefined;

export const heldByKeys = (field: string, values: readonly string[], reading: Reading): Held => ({
  may: maskWhere(
    reading.members,
    (m) => keysIn(m, field, reading)?.some((k) => values.includes(k)) === true,
  ),
  sure: maskWhere(
    reading.members,
    (m) => keysIn(m, field, reading)?.every((k) => values.includes(k)) === true,
  ),
});
