import { availableParallelism } from 'node:os';
import { radvStatistics } from './radv.js';
import { tintSpirv } from './tint.js';
import type { Radv } from './tools.js';
import type { Job, Outcome } from './types.js';

export async function measureJobs(
  radv: Radv,
  scratch: string,
  jobs: ReadonlyMap<string, Job>,
): Promise<Map<string, Outcome>> {
  const compiled = await tintSpirv(jobs);
  const outcomes = new Map<string, Outcome>();
  const pending = [...jobs];
  const worker = async (): Promise<void> => {
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      const [key, job] = next;
      const spirv = compiled.get(key)!;
      outcomes.set(
        key,
        'error' in spirv ? spirv : await radvStatistics(radv, scratch, job, spirv.modules),
      );
    }
  };
  await Promise.all(Array.from({ length: availableParallelism() }, worker));
  return outcomes;
}
