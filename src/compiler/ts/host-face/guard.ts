import { guardSlotOf, type GuardSlot } from '../../../core/fp64/wgsl-guard.js';
import type { DrawBinding } from '../../../core/host-entry.js';

export function guardOf(wgsl: string | undefined): { guard?: GuardSlot } {
  const guard = wgsl === undefined ? undefined : guardSlotOf(wgsl);
  return guard === undefined ? {} : { guard };
}

export function guardBinding(at: GuardSlot): DrawBinding {
  return { name: '_fp64', ...at, space: 'texture', s: 'texture_2d<f32>', guard: true };
}
