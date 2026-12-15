import { at } from '../../core/overrides.js';
import type { PackEntry } from '../../core/manifest-types.js';

export function checkDispatchSize(
  limits: Readonly<Record<string, number>>,
  e: PackEntry,
  wg: readonly [number, number, number],
): void {
  const max = limits['maxComputeWorkgroupsPerDimension'];
  if (max === undefined) return;
  for (let axis = 0; axis < 3; axis++)
    if (wg[axis]! > max)
      throw new RangeError(
        `"${e.name}"${at(e)}: ${wg[axis]} workgroups in ${'xyz'[axis]}; this device dispatches at most ${max} in one dimension (maxComputeWorkgroupsPerDimension).`,
      );
}
