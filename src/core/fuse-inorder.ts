// Implements: Rule 11.13 (docs/language-design.md; traced in reqs/).

import type { CheckedEntry } from './host-compute.js';
import type { CheckedCall } from './host-kernel.js';
import type { CallOwner } from './owner.js';
import {
  aloneShapes,
  execute,
  laterTierReasons,
  tiersOfCalls,
  type Settled,
  type SettledGroup,
} from './fuse-run.js';
import type { Plan, RecordedCall, ScratchState } from './fuse-record.js';
import type { FuseReport } from './fuse-report.js';

export const NO_PLANNER = 'this build carries no fuse planner, so its calls run in order';

async function settleInOrder(
  calls: readonly RecordedCall[],
  checked: readonly (CheckedCall | CheckedEntry)[],
  owner: CallOwner,
): Promise<Settled<never>> {
  const choices = await tiersOfCalls(calls, checked, owner);
  const tiers = choices.map((c) => c.tier);
  const groups = calls.map((_, i): SettledGroup => {
    const shapes = aloneShapes(calls, tiers, i);
    return {
      calls: [i],
      fused: false,
      tier: tiers[i]!,
      ...(shapes !== undefined ? { workgroupShapes: shapes } : {}),
    };
  });
  const explained = laterTierReasons(calls, choices, groups).map((g) =>
    g.why === undefined && g.calls[0] !== 0 ? { ...g, why: NO_PLANNER } : g,
  );
  return { groups: explained, runs: groups.map(() => undefined) };
}

export function runPlan(
  calls: readonly RecordedCall[],
  planned: Plan,
  scratch: readonly ScratchState[],
  owner: CallOwner,
): Promise<FuseReport> {
  return execute<never>(calls, planned, scratch, owner, {
    settle: settleInOrder,
    runFused: () => Promise.reject(new Error('fuse(): an in-order plan holds no fused group.')),
  }).then((report) => ({ ...report, inOrder: true as const }));
}
