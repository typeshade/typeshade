// Implements: Rule 11.13 (docs/language-design.md; traced in reqs/).

import type { FuseReport } from './fuse-report.js';
import { RecordedBatch } from './host-entry/recorded-batch.js';
import type { CheckedEntry } from './host-compute.js';
import { checkIncoming } from './host-failure.js';
import type { GpuCounts } from './host-entry.js';
import {
  checkCall,
  kernelInputs,
  runChecked,
  tierFit,
  type CheckedCall,
  type Finish,
  type KernelFace,
  type PlanRun,
} from './host-kernel.js';
import type { CallOwner } from './owner.js';
import type { ResidentArrayState } from './resident.js';
import { TIERS, type Tier } from './tiers.js';
import { onLaterTier } from './fuse-tier-reason.js';
import {
  nameOf,
  writtenBy,
  type Plan,
  type PlanGroup,
  type RecordedCall,
  type RecordedEntry,
  type ScratchState,
} from './fuse-record.js';

export interface Choice {
  readonly tier: Tier;
  readonly why: readonly string[];
}

async function firstTier(
  owner: CallOwner,
  fit: (tier: Tier) => Promise<{ readonly why?: string | undefined }>,
): Promise<Choice> {
  const why: string[] = [];
  for (const tier of owner.tiers()) {
    const no = (await fit(tier)).why;
    if (no === undefined) return { tier, why };
    why.push(no);
  }
  return { tier: 'cpu', why };
}

export function tierOf(k: KernelFace, c: CheckedCall, owner: CallOwner): Promise<Choice> {
  return firstTier(owner, (tier) => tierFit(k, c, owner, tier));
}

function tierOfEntry(c: RecordedEntry, owner: CallOwner): Promise<Choice> {
  return firstTier(owner, (tier) => c.host.entryTierFit(c.e, owner, tier));
}

export const tiersOfCalls = async (
  calls: readonly RecordedCall[],
  checked: readonly (CheckedCall | CheckedEntry)[],
  owner: CallOwner,
): Promise<Choice[]> => {
  const choices: Choice[] = [];
  for (const [i, c] of calls.entries())
    choices.push(
      c.kind === 'kernel'
        ? await tierOf(c.k, checked[i] as CheckedCall, owner)
        : await tierOfEntry(c, owner),
    );
  return choices;
};

export interface SettledGroup extends PlanGroup {
  readonly tier: Tier;
}

export type SettledPlan = Omit<Plan, 'groups'> & { readonly groups: readonly SettledGroup[] };

export interface Settled<R> {
  readonly groups: readonly SettledGroup[];
  readonly runs: readonly (R | undefined)[];
}

export function aloneShapes(
  calls: readonly RecordedCall[],
  tiers: readonly Tier[],
  i: number,
): (readonly [number, number, number])[] | undefined {
  const c = calls[i]!;
  if (tiers[i] !== 'webgpu') return undefined;
  if (c.kind === 'entry') return [c.e.wg];
  return c.k.gpu !== undefined ? c.k.gpu.loops.map((l) => [l.wg, 1, 1] as const) : undefined;
}

export function laterTierReasons(
  calls: readonly RecordedCall[],
  choices: readonly Choice[],
  groups: readonly SettledGroup[],
): SettledGroup[] {
  const best = TIERS.find((t) => choices.some((c) => c.tier === t));
  return groups.map((g) => {
    const i = g.calls[0]!;
    const why = choices[i]!.why;
    return g.why === undefined && g.tier !== best && why.length > 0
      ? { ...g, why: onLaterTier(nameOf(calls[i]!), g.tier, why) }
      : g;
  });
}

const regroup = (plan: Plan, groups: readonly SettledGroup[]): SettledPlan => ({
  ...plan,
  groups,
  barriers: groups.slice(1).map((g) => g.calls[0]!),
});

export interface Strategy<R> {
  prepare?(calls: readonly RecordedCall[], owner: CallOwner): Promise<void> | undefined;
  settle(
    calls: readonly RecordedCall[],
    checked: readonly (CheckedCall | CheckedEntry)[],
    owner: CallOwner,
  ): Promise<Settled<R>>;
  runFused(
    group: PlanGroup,
    fused: R,
    calls: readonly RecordedCall[],
    checked: readonly (CheckedCall | CheckedEntry)[],
    run: PlanRun,
  ): Promise<Finish[]>;
}

export async function execute<R>(
  calls: readonly RecordedCall[],
  planned: Plan,
  scratch: readonly ScratchState[],
  owner: CallOwner,
  strategy: Strategy<R>,
): Promise<FuseReport> {
  let plan: SettledPlan;
  const counts: GpuCounts = { dispatches: 0, submissions: 0, groupDispatches: [] };
  const tiers = new Set<Tier>();
  let batch: RecordedBatch | undefined;
  const gpuTimes = new Map<number, number | null>();
  const run: PlanRun = {
    owner,
    counts,
    tiers,
    group: undefined,
    gpuTimes,
    batchOn(d) {
      batch ??= new RecordedBatch(d, counts, gpuTimes);
      if (batch.device !== d) throw new Error('fuse(): the device changed while the scope ran.');
      batch.group = run.group;
      return batch;
    },
    flush: async () => batch?.flush(),
  };
  const finishes: Finish[] = [];
  const results: unknown[] = [];
  for (const s of scratch) s.phase = 'running';
  try {
    const preparing = strategy.prepare?.(calls, owner);
    if (preparing !== undefined) await preparing;
    const checked = calls.map((c) =>
      c.kind === 'kernel'
        ? checkCall(c.cpu, c.k, c.argc, c.args)
        : c.host.checkEntryCall(c.e, c.argc, c.bindings, c.workgroups),
    );
    const supplied = new Set<ResidentArrayState>();
    calls.forEach((c, i) => {
      checkIncoming(
        c.kind === 'kernel'
          ? kernelInputs(c.k, checked[i] as CheckedCall, c.incoming)
          : c.host.entryInputs(c.e, checked[i] as CheckedEntry, c.incoming),
        supplied,
      );
      for (const s of writtenBy(c)) supplied.add(s);
    });
    const settled = await strategy.settle(calls, checked, owner);
    plan = regroup(planned, settled.groups);
    for (const [gi, g] of settled.groups.entries()) {
      run.group = gi;
      const fused = settled.runs[gi];
      if (fused !== undefined) {
        const done = await strategy.runFused(g, fused, calls, checked, run);
        g.calls.forEach((i, m) => (finishes[i] = done[m]!));
        continue;
      }
      for (const i of g.calls) {
        const c = calls[i]!;
        if (c.kind === 'entry') {
          await c.host.runEntry(c.cpu, c.e, checked[i] as CheckedEntry, run);
          finishes[i] = async () => undefined;
        } else finishes[i] = await runChecked(c.cpu, c.k, checked[i] as CheckedCall, run);
      }
    }
    await run.flush();
    for (const [i, finish] of finishes.entries()) results[i] = await finish();
  } catch (error) {
    batch?.discard();
    for (const c of calls) {
      for (const s of writtenBy(c)) {
        s.error = error;
        s.ahead = false;
      }
      c.settle.reject(error);
    }
    throw error;
  } finally {
    for (const s of scratch) s.release();
  }
  calls.forEach((c, i) => {
    for (const s of writtenBy(c)) s.error = undefined;
    if (c.kind === 'kernel') c.settle.resolve(results[i]);
    else c.settle.resolve();
  });
  const webgpuScratch = { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 };
  for (const s of scratch) {
    webgpuScratch.allocations += s.webgpuScratch.allocations;
    webgpuScratch.allocatedBytes += s.webgpuScratch.allocatedBytes;
    webgpuScratch.reuses += s.webgpuScratch.reuses;
    webgpuScratch.reusedBytes += s.webgpuScratch.reusedBytes;
  }
  return {
    tier: TIERS.find((t) => tiers.has(t)) ?? 'cpu',
    dispatches: counts.dispatches,
    submissions: counts.submissions,
    webgpuScratch,
    groups: plan.groups.map((g, gi) => {
      const ns = gpuTimes.get(gi);
      return {
        calls: g.calls.map((i) => plan.calls[i]!.name),
        fused: g.fused,
        tier: g.tier,
        dispatches: counts.groupDispatches![gi] ?? 0,
        ...(g.why !== undefined ? { why: g.why } : {}),
        ...(g.workgroupShapes !== undefined ? { workgroupShapes: g.workgroupShapes } : {}),
        ...(typeof ns === 'number' ? { gpuTime: ns } : {}),
        ...(g.calls.some((i) => plan.calls[i]!.indirect) ? { indirect: true as const } : {}),
      };
    }),
  };
}
