import { provenDiffering, type Reading } from './reading.js';

export function twoReadingsAmong(xs: readonly Reading[], single: boolean): TwoReadings | undefined {
  const proven = xs.find((x) => provenDiffering(x) && x.signed !== true && !x.reassigned);
  if (proven !== undefined && (!single || xs.length === 1))
    return { u32: proven.u32, ts: proven.ts };
  const unproven = xs.some((x) => (x.unproven && !x.oneValue) || provenDiffering(x));
  return unproven ? { u32: NaN, ts: NaN, unproven: true } : undefined;
}

export interface TwoReadings {
  readonly u32: number;
  readonly ts: number;
  readonly unproven?: boolean;
  readonly noEdit?: boolean;
}
