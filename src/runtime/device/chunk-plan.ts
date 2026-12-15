import { runScope, type FuseScope } from '../../core/fuse-record.js';
import type { FuseReport } from '../../core/fuse-report.js';
import type { CallOwner } from '../../core/owner.js';
import { kernelQueue } from '../../core/resident.js';
import { learnRate, type ChunkRate } from '../chunk.js';

export function chunkedPlan(
  body: (scope: FuseScope) => void,
  chunk: { readonly key: string; readonly units: number },
  owner: CallOwner,
  rates: Map<string, ChunkRate>,
  fence: () => Promise<number>,
): Promise<FuseReport> {
  let started: Promise<number>;
  try {
    started = kernelQueue.run(fence);
  } catch (error) {
    return Promise.reject(error);
  }
  const plan = runScope(body, owner);
  const stopped = kernelQueue.run(fence);
  return Promise.all([started, plan, stopped]).then(([from, report, to]) => {
    const elapsedMs = to - from;
    rates.set(chunk.key, learnRate(rates.get(chunk.key), chunk.units, elapsedMs));
    return { ...report, chunk: Object.freeze({ key: chunk.key, units: chunk.units, elapsedMs }) };
  });
}
