import { canonicalInterpolation, emittedInterpolation } from '../passes/varying-interpolate.js';
import type { ShaderType } from '../ir/index.js';

/** The interpolation of one varying: its type and its sampling, both written. A consumer that
 *  attaches its own stage reads the pair and does not need WGSL's defaults.
 *
 *  Exported from `typeshade`.
 */
export type Interpolation = readonly [
  type: 'perspective' | 'linear' | 'flat',
  sampling: 'center' | 'centroid' | 'sample' | 'first' | 'either',
];

export function interpolationOf(field: {
  readonly type: ShaderType;
  readonly interpolate?: string | undefined;
  readonly location?: number | undefined;
}): Interpolation {
  return canonicalInterpolation(emittedInterpolation(field)).split(
    ', ',
  ) as unknown as Interpolation;
}
