// Implements: Rule 11.13 (docs/language-design.md; traced in reqs/).
// The deferred executor of a recorded fuse plan (change 0085).
// core/fuse-record.ts runs the body and reserves the queue position before importing this file.
// This executor validates all calls, settles groups, emits fused WGSL and submits their work.
// It settles recorded promises and written residents together and releases scratch storage.
// Public FuseScope declarations stay here as type-only imports for existing declaration paths.
// The executor and its chunks contain no front end or external package (Rule 11.11).

import type { FuseReport } from './fuse-report.js';
export type { FuseReport } from './fuse-report.js';
import type { Fused } from './fuse-entry.js';
import { uniformFor } from './fuse-entry/uniform.js';
import { f64CodeFor, fusedWithF64, type F64Code } from './fuse-f64.js';
import {
  assignSlots,
  DEFAULT_STORAGE_BUFFERS,
  groupCalls,
  type GroupCall,
  type PlannedCall,
} from './fuse-group.js';
import { reportOf, packed, type GpuBuffer, type Layout } from './host-entry.js';
import type { CheckedEntry } from './host-compute.js';
import {
  grid,
  reduceOnGpu,
  tailResult,
  type CheckedCall,
  type Finish,
  type Folded,
  type PlanRun,
} from './host-kernel.js';
import type { CallOwner } from './owner.js';
import { ResidentArrayState } from './resident.js';
import {
  aloneShapes,
  execute,
  laterTierReasons,
  tiersOfCalls,
  type Settled,
  type SettledGroup,
} from './fuse-run.js';

import {
  kernelOf,
  nameOf,
  ScratchState,
  type Plan,
  type PlanGroup,
  type RecordedCall,
  type RecordedKernel,
} from './fuse-record.js';
export { buildPlan, runScope, ScratchState } from './fuse-record.js';
export type { Plan, PlanCall, PlanDependency, PlanGroup, PlanInput } from './fuse-record.js';

/**
 * The `Buffer` that `scope.scratch()` returns for each element, by the element's name.
 * `runtime/resource.ts` adds the members (`Buffer<f32>` for `f32`, and so on) by declaration
 * merging, so `typeshade/fuse` reaches no module of the program runtime, not even for a type
 * (`scripts/bundle-boundary.ts`). Not API.
 */
export interface ScratchBuffers {
  /** No element: what `scope.scratch()` returns before the program runtime's types load. */
  readonly none?: never;
}

// Why: `unknown`, not `never`, before the program runtime's types load, so that a use of the
// handle is a type error and not a `never` that passes every check (the review of #1257, N1).
export type ScratchBuffer<E extends string> = ScratchBuffers extends {
  readonly [K in E]: infer B;
}
  ? B
  : unknown;

/**
 * What the body of a `fuse` call receives: the scope that records the kernel calls the body
 * makes, and makes the scratch arrays they share.
 *
 * Exported from `typeshade/fuse`.
 */
export interface FuseScope {
  /** How many kernel calls the body has made so far. The scope has recorded them and has not
   *  run them: they run when the body returns. */
  readonly recorded: number;
  /**
   * Make a scratch array: a handle for an intermediate between the calls of the body, which the
   * host never reads. A kernel call in the body takes it where it takes an `array<f32>`,
   * `array<i32>`, `array<u32>` or `array<vec4f>`, as the `element` says. It holds zeros when the
   * plan starts, as a new buffer does. A `'vec4f'` array holds `length` vectors, so `4 × length`
   * numbers. It is a `Buffer` (change 0138, Amendment A10, slice 1): a `Buffer<vec4f>` for
   * `'vec4f'`, whose `length` counts vectors (Amendment A11, Q5).
   *
   * Where the plan fuses every call that takes it into one dispatch, and each call reaches it
   * at exactly the loop's counter and never by its length, the fused entry holds it as a local:
   * no device buffer and no host array of `length` elements is made. Otherwise the plan makes a
   * zeroed device buffer for the scope, or on the CPU tier and WebGL2 a zeroed host array when
   * the first call needs it, and frees it when the plan has run, on success and on failure.
   *
   * `read()`, `set()`, `resize()`, `at()` and `needsUpdate` of the handle are a `TypeError` naming
   * it as scratch, and so is a
   * kernel call that takes it outside the body of the scope that made it or after the plan has
   * run. So is an entry call that takes it, in the body or after the plan has run: only a kernel
   * call of the body may take a scratch array. `dispose()` does nothing: the plan frees the array,
   * so a host that disposes every handle it holds stays correct. A `Buffer` from `array()` keeps
   * its buffer and its write inside a fused group, so the host may read it after the scope.
   *
   * @param length - how many elements it holds, a whole number from 0 to 4294967295.
   * @param element - the type of an element, `'f32'` when left out. `'vec4f'` is an element of
   *   four `f32` numbers, so the array takes `4 × length` numbers.
   * @returns the handle, which a kernel call takes as a `Buffer`.
   * @throws `TypeError` for a length that is not a whole number in that range, an element that
   *   is none of the four, and a call made when the body is not running.
   */
  scratch(length: number, element?: 'f32'): ScratchBuffer<'f32'>;
  scratch(length: number, element: 'i32'): ScratchBuffer<'i32'>;
  scratch(length: number, element: 'u32'): ScratchBuffer<'u32'>;
  scratch(length: number, element: 'vec4f'): ScratchBuffer<'vec4f'>;
}

/** What a group of more than one call runs as: its entry, and the array each slot binds. */
interface FusedRun {
  readonly fused: Fused;
  readonly arrays: readonly object[];
}

/**
 * Settle the groups of calls that have been checked: which tier each runs on, the storage buffers
 * the device allows a dispatch, the groups the planner makes and the entry of each group of
 * several calls. A group whose entry cannot be built runs its calls apart, and says why. A group
 * that runs on a later tier than the best tier of the plan, and that the planner gives no reason,
 * says what each tier before its own had against its call (change 0118).
 */
async function settle(
  calls: readonly RecordedCall[],
  checked: readonly (CheckedCall | CheckedEntry)[],
  owner: CallOwner,
  f64: F64Code | undefined,
): Promise<Settled<FusedRun>> {
  const choices = await tiersOfCalls(calls, checked, owner);
  const tiers = choices.map((c) => c.tier);
  // The limit is read from the device's report (change 0051, Rule 11.13 F5). The report is read
  // from the device the await gave, so the plan takes no step its await sequence did not take.
  const device = tiers.includes('webgpu') ? await owner.device() : null;
  const limit =
    (device === null ? undefined : reportOf(device).limits['maxStorageBuffersPerShaderStage']) ??
    DEFAULT_STORAGE_BUFFERS;
  const seen: PlannedCall[] = calls.map((c, i): PlannedCall => {
    if (c.kind === 'entry') return { entry: c.e.name, tier: tiers[i]! };
    const at = checked[i] as CheckedCall;
    return {
      k: c.k,
      // An array is known by its identity: a `Resident`'s state, or the host array.
      arrays: c.k.params.map((p, a) =>
        p.k === 'array' ? (at.states[a] ?? (at.hosts[a] as object)) : undefined,
      ),
      range: at.ranges?.[0],
      tier: tiers[i]!,
      // A held length (change 0094): such a call is a group of its own.
      ...(at.held.some((h) => h !== undefined) ? { held: true as const } : {}),
    };
  });
  const groups: SettledGroup[] = [];
  const runs: (FusedRun | undefined)[] = [];
  // The scratch arrays of the scope: a group that fuses every call that names one holds it as a
  // local.
  const scratch = new Set<object>(
    seen.flatMap((c) => ('entry' in c ? [] : c.arrays)).filter((a) => a instanceof ScratchState),
  );
  const alone = (i: number) => aloneShapes(calls, tiers, i);
  for (const planned of groupCalls(seen, limit, scratch)) {
    // The calls of a group run on one tier: only WebGPU fuses, and any other group is one call.
    const g: SettledGroup = {
      calls: planned.calls,
      fused: planned.fused,
      tier: tiers[planned.calls[0]!]!,
      ...(planned.why !== undefined ? { why: planned.why } : {}),
    };
    if (!g.fused) {
      const shapes = alone(g.calls[0]!);
      groups.push(shapes !== undefined ? { ...g, workgroupShapes: shapes } : g);
      runs.push(undefined);
      continue;
    }
    const { slots, arrays } = assignSlots(g.calls.map((i) => seen[i] as GroupCall));
    // The entry is built under the owner's flavor of the emulated double (change 0073).
    const fused = fusedWithF64(
      f64,
      g.calls.map((i, m) => ({ k: kernelOf(calls[i]!).k, slots: slots[m]! })),
      arrays.flatMap((a, at) => (planned.contracted.includes(a) ? [at] : [])),
      owner.fp64Flavor(device ?? undefined),
    );
    if (!('none' in fused)) {
      groups.push({ ...g, workgroupShapes: [[fused.wg, 1, 1] as const] });
      runs.push({ fused, arrays });
      continue;
    }
    g.calls.forEach((i, m) => {
      const [before, name] = [nameOf(calls[g.calls[m - 1] ?? i]!), nameOf(calls[i]!)];
      const why =
        m === 0
          ? g.why
          : `${before} and ${name} run as two dispatches because the fused entry could not be built: ${fused.none}`;
      const shape = alone(i);
      groups.push({
        calls: [i],
        fused: false,
        tier: tiers[i]!,
        ...(why !== undefined ? { why } : {}),
        ...(shape !== undefined ? { workgroupShapes: shape } : {}),
      });
      runs.push(undefined);
    });
  }
  return { groups: laterTierReasons(calls, choices, groups), runs };
}

/**
 * Run the calls of a group as one dispatch: each distinct array is bound once, a `Resident` as
 * the buffer it already has on the device, as a call outside a scope binds it, and the dispatch
 * joins the plan's batch. The result of each call is what its tail gives, which a {@link Finish}
 * computes once the plan has submitted. A fused group is a group of calls that run on WebGPU, and
 * none has an empty range.
 *
 * A group whose last call reduces is that call's reduction with the calls before it as a prologue
 * (F6): its loop entry, then one fold entry for each level of partials, run as `callKernel` runs
 * them (`reduceOnGpu`). They are dispatches of the plan's batch like the others: the levels share
 * one device buffer of partials, each with a uniform of its own, and the folded values are copied
 * in the plan's submission and wait for the end of it. The tail of the last call takes what the
 * levels folded, and the tails of the others fold nothing.
 */
async function runFused(
  group: PlanGroup,
  f: FusedRun,
  calls: readonly RecordedCall[],
  checked: readonly (CheckedCall | CheckedEntry)[],
  run: PlanRun,
): Promise<Finish[]> {
  // A fused group holds kernel calls only (F8): each access below is of a kernel call.
  const kernel = (i: number): RecordedKernel => kernelOf(calls[i]!);
  const kernelChecked = (i: number): CheckedCall => checked[i] as CheckedCall;
  const d = (await run.owner.device())!;
  run.tiers.add('webgpu');
  const values: Record<string, unknown> = {};
  const onDevice = new Map<string, GpuBuffer>();
  // An array the entry holds as a local has no slot here: nothing of it is bound.
  f.fused.slots.forEach((slot) => {
    const array = f.arrays[slot.array]!;
    if (array instanceof ResidentArrayState)
      onDevice.set(
        slot.name,
        array.bufferFor(
          d,
          slot.binding.layout as Layout & { k: 'a' },
          () => packed(slot.binding, array.host),
          slot.written,
        ),
      );
    else values[slot.name] = array;
  });
  const ranges = group.calls.map((i) => kernelChecked(i).ranges![0]!);
  const uniform = uniformFor(
    group.calls.map((i, m) => ({
      k: kernel(i).k,
      hosts: kernelChecked(i).hosts,
      range: ranges[m]!,
    })),
  );
  values[f.fused.args.name] = uniform;
  const { reduce } = f.fused;
  let folded: Folded | undefined;
  if (reduce === undefined)
    await run
      .batchOn(d)
      .add(
        f.fused.entry,
        { values, images: new Map(), samplers: new Map(), onDevice },
        grid(Math.ceil(ranges[0]!.n / f.fused.wg)).wg,
      );
  else
    folded = await reduceOnGpu(
      d,
      {
        loop: f.fused.entry,
        fold: reduce.fold,
        args: f.fused.args.name,
        wg: f.fused.wg,
        vars: reduce.vars,
        fields: reduce.fields,
      },
      ranges[0]!.n,
      uniform,
      values,
      onDevice,
      run.batchOn(d),
    );
  const last = group.calls.length - 1;
  return group.calls.map(
    (i, m): Finish =>
      async () =>
        tailResult(
          kernel(i).cpu,
          kernel(i).k,
          kernelChecked(i).values,
          folded !== undefined && m === last ? await folded() : [],
        ),
  );
}

export function runPlan(
  calls: readonly RecordedCall[],
  planned: Plan,
  scratch: readonly ScratchState[],
  owner: CallOwner,
): Promise<FuseReport> {
  let f64: F64Code | undefined;
  return execute(calls, planned, scratch, owner, {
    prepare: () => {
      const code = f64CodeFor(calls, owner);
      if (code instanceof Promise)
        return code.then((c) => {
          f64 = c;
        });
      f64 = code;
      return undefined;
    },
    settle: (c, checked, o) => settle(c, checked, o, f64),
    runFused,
  });
}
