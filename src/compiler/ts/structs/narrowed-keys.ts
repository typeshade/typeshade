// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { SourceFile } from 'typescript/ast';
import type { StructField } from '../../../core/ir/nodes.js';
import { keyFlow } from '../key-flow.js';
import { optionalInner } from '../optional/registry.js';
import { keysOf, sameKeys, type KeySet } from '../key-types.js';
import type { CollectedStruct } from '../struct-model.js';
import { mayStoreOtherKey } from './stored-keys.js';

const NARROWED = new WeakMap<StructField, KeySet>();

export const heldKeysOf = (field: StructField | undefined): KeySet | undefined =>
  field === undefined ? undefined : (NARROWED.get(field) ?? keysOf(field.type));

export const keysUnder = (struct: CollectedStruct, field: StructField): StructField =>
  struct.mixins !== undefined && NARROWED.has(field) ? { ...field } : field;

function withKeysOf(
  inherited: StructField,
  declared: StructField,
  declarer: CollectedStruct,
  fields: readonly StructField[],
  byName: ReadonlyMap<string, CollectedStruct>,
  file: SourceFile,
): StructField {
  const keys = heldKeysOf(declared);
  const held = heldKeysOf(inherited);
  if (keys === undefined || held === undefined || sameKeys(keys, held)) return inherited;
  if (keyFlow(declared.type, inherited.type) === 'none') return inherited;
  const required = [...fields, ...declarer.decl.fields]
    .filter((f) => optionalInner(f.type) === undefined)
    .map((f) => f.name);
  const sought = { field: declared.name, keys, required };
  if (mayStoreOtherKey(declarer, sought, byName, file)) return inherited;
  const narrowed = { ...inherited };
  NARROWED.set(narrowed, keys);
  return narrowed;
}

export function keepNarrowedKeys(
  fields: StructField[],
  seen: { field: StructField },
  declared: StructField,
  declarer: CollectedStruct,
  byName: ReadonlyMap<string, CollectedStruct>,
  file: SourceFile,
): void {
  const field = withKeysOf(seen.field, declared, declarer, fields, byName, file);
  fields[fields.indexOf(seen.field)] = field;
  seen.field = field;
}
