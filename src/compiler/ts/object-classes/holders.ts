import type { ShaderType } from '../../../core/ir/types.js';
import { isFunctionValue } from '../function-values/registry.js';
import type { StructLookup } from '../optional/values.js';
import { TAG_FIELD } from '../tagged/hierarchy.js';

export type CanHold = (type: ShaderType) => boolean;

export function holdersOf(
  literals: { has(name: string): boolean },
  structs: StructLookup,
): CanHold {
  const canHold = (type: ShaderType, open: ReadonlySet<string>): boolean => {
    if (type.kind === 'array') return canHold(type.elem, open);
    if (type.kind !== 'struct' || open.has(type.name)) return false;
    const decl = structs(type.name);
    if (literals.has(type.name) || isFunctionValue(type) || decl === undefined) return true;
    const inner = new Set([...open, type.name]);
    return decl.fields.some((f) => f.name === TAG_FIELD || canHold(f.type, inner));
  };
  return (type) => canHold(type, new Set());
}
