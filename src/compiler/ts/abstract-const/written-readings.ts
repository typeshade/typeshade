import type { Reading } from './reading.js';
import type { TwoReadings } from './readings-refusals.js';

export type WrittenInteger = 'u32' | 'i32';

const heldAs = (x: Reading, type: WrittenInteger): number =>
  type === 'u32' ? x.u32 >>> 0 : x.u32 | 0;

const differsAt = (x: Reading, type: WrittenInteger): boolean =>
  x.unknown !== true && x.unproven !== true && x.agreeing !== true && heldAs(x, type) !== x.ts;

export function readingsAtType(
  xs: readonly Reading[],
  type: WrittenInteger,
): TwoReadings | undefined {
  const proven = xs.find(
    (x) => x.tree && x.signed !== true && x.reassigned !== true && differsAt(x, type),
  );
  if (proven !== undefined) return { u32: proven.u32, ts: proven.ts };
  return xs.some((x) => (x.unproven === true && x.oneValue !== true) || differsAt(x, type))
    ? { u32: NaN, ts: NaN, unproven: true }
    : undefined;
}
