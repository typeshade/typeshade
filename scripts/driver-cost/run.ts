import { CANARY_JOBS, proveInstrument } from './canary.js';
import { distinctJobs } from './dedupe.js';
import { measureJobs } from './measure.js';
import type { Slot } from './entries.js';
import type { Radv } from './tools.js';
import type { Outcome } from './types.js';

export async function measureSlots(
  radv: Radv,
  scratch: string,
  slots: readonly Slot[],
): Promise<Map<string, Outcome>> {
  const jobs = distinctJobs([...CANARY_JOBS, ...slots.map((s) => s.job)]);
  const outcomes = await measureJobs(radv, scratch, jobs);
  proveInstrument(outcomes);
  return outcomes;
}
