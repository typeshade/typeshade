import type { ModuleVarDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { StructLookup } from '../optional.js';
import { holdsAtomic } from './atomic-holders.js';

export function typeRefusal(
  t: ShaderType,
  space: ModuleVarDecl['space'],
  structsHere: StructLookup,
): string | undefined {
  if (
    t.kind === 'texture' ||
    t.kind === 'sampler' ||
    t.kind === 'storage-texture' ||
    t.kind === 'depth-texture' ||
    t.kind === 'sampler-comparison'
  ) {
    const shown =
      t.kind === 'storage-texture'
        ? 'storage texture'
        : t.kind === 'depth-texture'
          ? 'depth texture'
          : t.kind === 'sampler-comparison'
            ? 'comparison sampler'
            : t.kind;
    return `a ${shown} is a resource, declared bare with "declare const"`;
  }
  if (t.kind === 'array' && t.size === undefined) {
    return 'a runtime-sized array lives in a storage binding only; give this one a size, array<f32, 64>';
  }
  if (t.kind === 'array') return typeRefusal(t.elem, space, structsHere);
  if (space === 'private' && holdsAtomic(t, structsHere)) {
    return 'an atomic lives in storage or workgroup memory, not in a per-invocation variable';
  }
  return undefined;
}
