// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import type { ShaderType } from '../../../core/ir/types.js';
import { isUnion } from './registry.js';
import type { StructLookup } from '../optional/values.js';

export function unionWithin(
  t: ShaderType | undefined,
  structs: StructLookup,
  seen: Set<string> = new Set(),
): ShaderType | undefined {
  if (t === undefined) return undefined;
  if (isUnion(t)) return t;
  if (t.kind === 'array') return unionWithin(t.elem, structs, seen);
  if (t.kind === 'struct') {
    if (seen.has(t.name)) return undefined;
    seen.add(t.name);
    for (const f of structs(t.name)?.fields ?? []) {
      const w = unionWithin(f.type, structs, seen);
      if (w !== undefined) return w;
    }
  }
  return undefined;
}
