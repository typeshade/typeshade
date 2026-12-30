// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { StructField } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { keysOf, type KeySet } from '../key-types.js';
import { memberFunctionOf } from '../lower/class-access/checks.js';
import { optionalInner } from '../optional/registry.js';
import type { FieldKeys } from './held.js';
import { unionMembers } from './registry.js';

const keysWithin = (t: ShaderType): readonly string[] =>
  keysOf(t) ?? (unionMembers(t) ?? []).flatMap(keysWithin);

export function fieldKeysOf(
  struct: string,
  name: string,
  scope: LoweringScope,
  keysOfStored: (field: StructField | undefined) => KeySet | undefined,
): FieldKeys | undefined {
  const field = scope.structByName(struct)?.fields.find((f) => f.name === name);
  const type = field?.type ?? memberFunctionOf(struct, name, 'get', scope)?.decl.ret;
  if (type === undefined) return undefined;
  const always = keysOfStored(field);
  if (always !== undefined) return { keys: always, read: 'always-a-key' };
  const inner = optionalInner(type);
  const present = keysOf(inner);
  if (field !== undefined && present !== undefined)
    return { keys: present, read: 'may-hold-no-key' };
  return { keys: keysWithin(inner ?? type), read: 'only-in-its-member' };
}
