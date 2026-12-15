import type { ShaderType } from '../../../core/ir/types.js';
import type { StructLookup } from '../optional.js';

export function holdsAtomic(
  type: ShaderType,
  structs: StructLookup,
  seen: Set<string> = new Set(),
): boolean {
  if (type.kind === 'atomic') return true;
  if (type.kind === 'array') return holdsAtomic(type.elem, structs, seen);
  if (type.kind !== 'struct' || seen.has(type.name)) return false;
  seen.add(type.name);
  return (structs(type.name)?.fields ?? []).some((field) => holdsAtomic(field.type, structs, seen));
}
