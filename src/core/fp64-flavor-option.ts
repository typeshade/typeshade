import type { Fp64Flavor } from './passes/fp64-lower.js';

export const FP64_FLAVORS: readonly Fp64Flavor[] = ['float', 'integer'];

export function checkFp64Flavor(at: string, v: unknown): 'auto' | Fp64Flavor {
  if (v !== 'auto' && !FP64_FLAVORS.includes(v as Fp64Flavor))
    throw new TypeError(
      `${at}: "${String(v)}" is not a flavor setting of the emulated double; the choices are 'auto', 'float' and 'integer'.`,
    );
  return v as 'auto' | Fp64Flavor;
}
