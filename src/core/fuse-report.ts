// === The report of a fuse scope, and the arithmetic over several (Rule 11.13, change 0071) ===
//
// `FuseReport` is what `fuse()` and `device.fuse()` resolve to. It lives here, apart from the
// planner in `fuse-plan.ts`, so that `typeshade/runtime` can export the type and `mergeReports`
// without importing one line of the planner (Rule 11.11, change 0071 Amendment 2). Its tiers are
// the `Tier` of `./tiers.ts`, the one list of the tier names; the import is of a type only.

import type { Tier } from './tiers.js';

/**
 * What a `fuse` scope did once its plan had run. Dispatch and submission counts describe calls
 * to the device: a `dispatches` is one dispatch on WebGPU or one draw on WebGL2, and a
 * `submissions` is one `queue.submit`, including a read of a `Resident` that the plan needed.
 * `webgpuScratch` separately records storage acquired for the plan's scratch arrays.
 *
 * Exported from `typeshade/fuse`, from `typeshade/runtime` and from the root (change 0071,
 * Amendment 2), so a host that holds a report types it without importing the planner.
 */
export interface FuseReport {
  /** The best tier any call of the plan ran on, which is the best `tier` of its groups: WebGPU
   *  before WebGL2 before the CPU tier, and `'cpu'` when no call ran on a device. Each call runs
   *  on the first tier of `configure({ prefer })` that can run it, as a call outside a scope
   *  does. */
  readonly tier: Tier;
  /** How many dispatches the plan made: none on the CPU tier. */
  readonly dispatches: number;
  /** How many times the plan gave the WebGPU queue commands: none on the other tiers. One for
   *  a scope whose calls all run on WebGPU, the calls that reduce among them: the loop of a
   *  reduction, the dispatches that fold its partials and the copy of what it folded to are in
   *  that submission. A call that runs on WebGL2 or the CPU tier reads its arrays from the host,
   *  so the plan submits what it holds before it, and each read of a `Resident` from the device
   *  that the call needs is a submission too. */
  readonly submissions: number;
  /** WebGPU storage acquired for this plan's scratch arrays (change 0128). New runtime reports
   *  always include all four counters, including zeros. Omission in an older or manually made
   *  report means unknown. Bytes are buffer descriptor sizes, including layout padding, not
   *  physical GPU heap usage. Ordinary residents, reduction partials, staging, uniforms and
   *  WebGL2 or host storage are excluded. */
  readonly webgpuScratch?: {
    /** Newly created storage buffers acquired for scratch arrays. */
    readonly allocations: number;
    /** The sum of those new buffers' descriptor sizes. */
    readonly allocatedBytes: number;
    /** Existing storage buffers borrowed from the owner pool for scratch arrays. */
    readonly reuses: number;
    /** The sum of those borrowed buffers' descriptor sizes. */
    readonly reusedBytes: number;
  };
  /** The groups of calls, in order, each by the names of its kernel functions. A group that is
   *  `fused` shares a loop dispatch, with additional dispatches for reduction folds. `why`
   *  says, in the author's words, why a group stands apart from
   *  the one before it, or why it ran on a later tier than the plan's (see the group's `tier`);
   *  a group with nothing to say leaves it out. */
  readonly groups: readonly {
    readonly calls: readonly string[];
    readonly fused: boolean;
    /** The tier the calls of the group ran on (change 0118): every call of a fused group ran on
     *  WebGPU, and any other group is one call. A group that ran on a later tier than the plan's
     *  `tier`, and that has no other reason to give, says why in `why`: `b runs on the CPU, ` or
     *  `b runs on WebGL2, `, then the reason of each tier of the owner (`configure({ prefer })`,
     *  `createDevice({ prefer })`) before its own, in that order, joined by `; `. Each reason is
     *  the one the `Error` of a call that no tier can run gives that tier, without the
     *  `webgpu: `, `webgl2: ` or `cpu: ` before it. */
    readonly tier: Tier;
    /** Device commands this group made: direct/indirect dispatches on WebGPU, draws on WebGL2,
     *  zero on the CPU. Includes push stages, reduction folds and store-only entries. These
     *  counts sum to the report's `dispatches`; workgroup shapes do not determine them. */
    readonly dispatches: number;
    readonly why?: string;
    /** The workgroup of each dispatch the group made on WebGPU, as `[n, 1, 1]`, in dispatch
     *  order. A fused group or a single-loop call has one entry. A lone call of a function with
     *  more than one loop has one entry per loop: a map loop then a reducing loop gives
     *  `[[64,1,1],[256,1,1]]`. The fold levels of a reduction are not entries; they run at the
     *  size of their reducing loop. The entry that stores after a function's loops adds none
     *  (change 0094), so a function with no loop has `[]`. Absent exactly when the group does not
     *  run on WebGPU. */
    readonly workgroupShapes?: readonly (readonly [number, number, number])[];
    /** The GPU time of the group's compute passes, in nanoseconds, as the device measured it with
     *  timestamp queries (`timestamp-query`). Gaps between passes are in no group's time. The
     *  browser may round each timestamp to a coarser step. Absent when the device did not measure
     *  it: no `timestamp-query` feature, a group that does not run on WebGPU, or a failed read of
     *  the timestamps. It is not 0 in those cases. */
    readonly gpuTime?: number;
    /** Present, and `true`, for the group of an entry call whose workgroup count a
     *  `Resident<Uint32Array>` holds, `entry(bindings, { indirect, offset? })` (change 0075).
     *  Such a call is a group of its own. On WebGPU `dispatches` counts its dispatch once, whatever
     *  the counts hold, since the plan does not read them. The CPU tier and WebGL2 read them from
     *  the host copy when the call runs, and run nothing for a count with a 0 in it. */
    readonly indirect?: true;
  }[];
  /** Present, and `true`, when the plan ran in order and was not planned: the page carries no
   *  fuse planner (change 0196), so no calls were grouped into one dispatch, and every group has
   *  `fused: false`. Importing `typeshade/fuse` installs the planner. The bits are the planned
   *  scope's (Rule 11.13). Absent when the planner ran, and in a merged report that holds a planned one. */
  readonly inOrder?: true;
  /** The chunk of a long kernel the plan ran (change 0074): present exactly when the plan was
   *  `device.fuse(body, { chunk })`. `key` and `units` are the chunk's, and `elapsedMs` is the wall
   *  time, in milliseconds, from the start of the plan to its fence (`device.wait()`), which the
   *  device learns the rate of `key` from. */
  readonly chunk?: {
    readonly key: string;
    readonly units: number;
    readonly elapsedMs: number;
  };
}

const TIER_RANK = { cpu: 0, webgl2: 1, webgpu: 2 } as const;

/**
 * The report of several plans as one, as a plan of several groups reports its own: the
 * `dispatches` and the `submissions` summed, the `groups` in the order given, and the `tier` the
 * most capable report ran on (WebGPU before WebGL2 before the CPU tier). With no report it is
 * the report of a plan that did nothing: `'cpu'`, 0, 0 and no group. Each group is the one its
 * report held, not a copy, so each keeps the `tier` it ran on and its `why` (change 0118), while
 * the merged `tier` stays the best of the reports' tiers. A merged report has no `chunk` row, since
 * it is no one chunk (change 0074): `device.chunkRates` holds what the device measured of each key.
 * Scratch counters are summed only when every input records them; an omitted input keeps the
 * merged counters unknown. No inputs gives four known zeros (change 0128).
 *
 * Exported from `typeshade/runtime` and from the root (change 0071, Amendment 2).
 */
export function mergeReports(reports: readonly FuseReport[]): FuseReport {
  let tier: FuseReport['tier'] = 'cpu';
  let dispatches = 0;
  let submissions = 0;
  const groups: FuseReport['groups'][number][] = [];
  let webgpuScratch:
    | {
        allocations: number;
        allocatedBytes: number;
        reuses: number;
        reusedBytes: number;
      }
    | undefined = { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 };
  for (const r of reports) {
    if (TIER_RANK[r.tier] > TIER_RANK[tier]) tier = r.tier;
    dispatches += r.dispatches;
    submissions += r.submissions;
    groups.push(...r.groups);
    if (r.webgpuScratch === undefined) webgpuScratch = undefined;
    else if (webgpuScratch !== undefined) {
      webgpuScratch.allocations += r.webgpuScratch.allocations;
      webgpuScratch.allocatedBytes += r.webgpuScratch.allocatedBytes;
      webgpuScratch.reuses += r.webgpuScratch.reuses;
      webgpuScratch.reusedBytes += r.webgpuScratch.reusedBytes;
    }
  }
  return {
    tier,
    dispatches,
    submissions,
    groups,
    ...(reports.length > 0 && reports.every((r) => r.inOrder === true)
      ? { inOrder: true as const }
      : {}),
    ...(webgpuScratch === undefined ? {} : { webgpuScratch }),
  };
}
