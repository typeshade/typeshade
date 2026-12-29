// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { StructField } from '../../../core/ir/nodes.js';
import { keyFlow } from '../key-flow.js';
import { keysOf, sameKeys, type KeySet } from '../key-types.js';

const NARROWED = new WeakMap<StructField, KeySet>();

export const heldKeysOf = (field: StructField | undefined): KeySet | undefined =>
  field === undefined ? undefined : (NARROWED.get(field) ?? keysOf(field.type));

function withKeysOf(inherited: StructField, declared: StructField): StructField {
  const keys = heldKeysOf(declared);
  const held = heldKeysOf(inherited);
  if (keys === undefined || held === undefined || sameKeys(keys, held)) return inherited;
  if (keyFlow(declared.type, inherited.type) === 'none') return inherited;
  const narrowed = { ...inherited };
  NARROWED.set(narrowed, keys);
  return narrowed;
}

export function keepNarrowedKeys(
  fields: StructField[],
  seen: { field: StructField },
  declared: StructField,
): void {
  const field = withKeysOf(seen.field, declared);
  fields[fields.indexOf(seen.field)] = field;
  seen.field = field;
}
