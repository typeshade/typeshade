import type { DrawBinding } from '../host-entry.js';
import type { PackBinding } from '../manifest-types.js';

/** A manifest binding as the WebGL2 draw reads it. */
export function toDrawBinding(b: PackBinding): DrawBinding {
  const at = {
    name: b.name,
    group: b.group,
    binding: b.binding,
    s: b.type,
  };
  if (b.injected) return { ...at, space: 'texture', guard: true } as DrawBinding;
  if (b.resource.resourceKind === 'texture') return { ...at, space: 'texture' };
  if (b.resource.resourceKind === 'sampler') return { ...at, space: 'sampler' };
  if (b.resource.resourceKind === 'storage-texture') return { ...at, space: 'texture' };
  return {
    ...at,
    space: b.space === 'storage' ? 'storage' : 'uniform',
    writes: false,
    layout: { k: 's', t: 'u32' },
  };
}
