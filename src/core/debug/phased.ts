// ═══ A compute dispatch run in phases on the CPU (change 0054, the WebGL2 execution model) ═══
//
// `passes/phase-split.ts` cuts a compute entry into phases. This file runs the result the way
// the WebGL2 tier will, one pass at a time over every invocation of the dispatch:
//
//   - In a pass, each live invocation that is not waiting at a barrier runs its phase
//     function from its resume point to its next cut. It reads memory as the pass found it,
//     plus its own writes: each write it makes is recorded and undone when its run ends.
//   - The scatter then does every invocation's writes again, in invocation index order.
//   - The resolve pass performs the atomic operation of every invocation that stopped before
//     one, in invocation index order, and gives each its value.
//   - A workgroup whose live invocations all wait at the same barrier is released; one whose
//     invocations disagree about a barrier is an error, as in `dispatch.ts`.
//
// Invocation index order is the order of the workgroups (x fastest, then y, then z) and,
// within one, of `local_invocation_index`.

import type { HostRun } from '../host-externs.js';
import { zeroOf, type CpuValue } from '../cpu-runtime.js';
import { stageOf, workgroupShapeOf, type ModuleDecl } from '../ir/index.js';
import { resolveWorkgroupShape } from '../ir/workgroup.js';
import { nameTable } from '../name-table.js';
import { sourceSpanOf } from '../ir/span.js';
import { validateForCpu } from '../passes/host-lowering.js';
import { autoVars } from '../passes/opt/index.js';
import { froundF32 } from '../passes/precision.js';
import { initialPrivates } from './privates.js';
import { holdsOneObjectTwice, isObject } from './shared-objects.js';
import { splitPhases, type PhaseCut, type PhasePlan } from '../passes/phase-split.js';
import { evalExpr, makeCtx, runFunction, type JournalEntry, type StepCtx } from './interp.js';
import { drain } from './interp/drain.js';
import { paramValue, type WorkgroupCount } from './dispatch.js';
import { runPasses } from '../phase-schedule.js';
import type { ConsoleSink } from '../console.js';
import type { CpuPrecision, DispatchReport } from '../oracle.js';

/** What a phased dispatch did: {@link DispatchReport}, and how many passes it ran. */
export interface PhasedReport extends DispatchReport {
  readonly passes: number;
}

export type Vec3 = readonly [number, number, number];

interface Invocation extends Scheduled {
  readonly workgroup: number;
  readonly wid: Vec3;
  readonly gid: Vec3;
  readonly args: CpuValue[];
  readonly privates: Record<string, CpuValue>;
  waiting: boolean;
  log: JournalEntry[];
}

export interface PhasedOptions {
  readonly gpuStubs?: boolean;
  readonly precision?: CpuPrecision;
  readonly consoleSink?: ConsoleSink | undefined;
  readonly host?: HostRun | undefined;
  /** The write log's size; four by default (change 0054, decision 4). */
  readonly logEntries?: number;
  readonly overrides?: Readonly<Record<string, CpuValue>>;
}

/** Split the `@compute` entry `entry` of `m` into phases and run it over `workgroups`, as
 *  `dispatchCompute` does with the same arguments, but in the WebGL2 tier's order. */
export function dispatchPhased(
  m: ModuleDecl,
  entry: string,
  workgroups: WorkgroupCount,
  bindings: Record<string, CpuValue>,
  opts?: PhasedOptions,
): PhasedReport {
  m = validateForCpu(m);
  let prepared = autoVars(m);
  if (opts?.precision === 'f32') prepared = froundF32(prepared);
  const decl = prepared.funcs.find((f) => f.name === entry);
  if (!decl) throw new Error(`typeshade/cpu: no function "${entry}" in module`);
  if (stageOf(decl) !== 'compute') {
    throw new Error(
      `typeshade/cpu: dispatch runs a @compute entry; "${entry}" is ${stageOf(decl) ?? 'a helper function'}`,
    );
  }
  const plan = splitPhases(prepared, entry, {
    ...(opts?.logEntries !== undefined ? { logEntries: opts.logEntries } : {}),
  });
  return runPlan(plan, workgroups, bindings, opts);
}

/** Run a split entry over `workgroups` workgroups against `bindings`, which it writes in place;
 *  a scalar binding the entry wrote is copied back when the dispatch ends. */
export function runPlan(
  plan: PhasePlan,
  workgroups: WorkgroupCount,
  bindings: Record<string, CpuValue>,
  opts?: PhasedOptions,
): PhasedReport {
  const m = plan.module;
  const decl = m.funcs.find((f) => f.name === plan.entry)!;
  const declaredShape: Vec3 = workgroupShapeOf(decl) ?? [64, 1, 1];
  const nwg: Vec3 = typeof workgroups === 'number' ? [workgroups, 1, 1] : workgroups;
  const base = { ...makeCtx(m, opts?.gpuStubs ?? false, opts?.overrides), host: opts?.host };
  const size = resolveWorkgroupShape(declaredShape, decl.workgroupSizeOverrides, base.overrides);
  for (const [k, v] of Object.entries(bindings)) base.bindings[k] = v;
  const vars = m.vars ?? [];
  const memory: Record<string, CpuValue>[] = [];
  const invocations: Invocation[] = [];
  for (let wz = 0; wz < nwg[2]; wz++) {
    for (let wy = 0; wy < nwg[1]; wy++) {
      for (let wx = 0; wx < nwg[0]; wx++) {
        const wid: Vec3 = [wx, wy, wz];
        const shared = nameTable<CpuValue>();
        for (const v of vars) {
          if (v.space === 'workgroup')
            shared[v.name] = zeroOf(v.type, base.structs, base.overrides);
        }
        memory.push(shared);
        for (let lz = 0; lz < size[2]; lz++) {
          for (let ly = 0; ly < size[1]; ly++) {
            for (let lx = 0; lx < size[0]; lx++) {
              const lid: Vec3 = [lx, ly, lz];
              const gid: Vec3 = [wx * size[0] + lx, wy * size[1] + ly, wz * size[2] + lz];
              const lidx = lx + ly * size[0] + lz * size[0] * size[1];
              invocations.push({
                workgroup: memory.length - 1,
                wid,
                gid,
                args: decl.params.map((p) =>
                  paramValue(p, gid, lid, lidx, wid, nwg, size[0] * size[1] * size[2]),
                ),
                privates: initialPrivates(vars, base),
                waiting: false,
                log: [],
              });
            }
          }
        }
      }
    }
  }
  const ctxOf = (inv: Invocation, journal: JournalEntry[] | undefined): StepCtx => ({
    ...base,
    vars: memory[inv.workgroup]!,
    privates: inv.privates,
    ...(journal ? { journal } : {}),
    ...(opts?.consoleSink ? { consoleSink: opts.consoleSink, invocation: inv.gid } : {}),
    frames: [],
    stubbed: new Set<string>(),
    stubHits: 0,
  });
  let keepsApart: boolean | undefined;
  const hostKeepsApart = (): boolean =>
    (keepsApart ??= !holdsOneObjectTwice(Object.values(base.bindings)));
  const { passes, barrierPhases } = schedulePasses(plan, invocations, size, {
    pass(runnable) {
      // Each invocation runs against memory as the pass found it, plus its own writes.
      for (const inv of runnable) {
        const journal: JournalEntry[] = [];
        drain(runFunction(decl, inv.args, undefined, ctxOf(inv, journal)));
        for (let i = journal.length - 1; i >= 0; i--) journal[i]!.undo();
        inv.log = journal;
      }
      const followsParts =
        runnable.some((inv) => inv.log.some((entry) => entry.replacesParts)) && hostKeepsApart();
      const successor = new Map<object, object>();
      const holderNow = <T extends object>(holder: T): T => {
        const passed = new Set<object>();
        let at: object = holder;
        while (successor.has(at) && !passed.has(at)) {
          passed.add(at);
          at = successor.get(at)!;
        }
        if (followsParts) for (const old of passed) successor.set(old, at);
        return at as T;
      };
      const succeed = (before: object, after: object): void => {
        successor.set(before, after);
        const parts = new Map<string, unknown>(Object.entries(after));
        for (const [key, part] of Object.entries(before)) {
          const next = parts.get(key);
          if (isObject(part) && isObject(next)) succeed(part, next);
        }
      };
      for (const inv of runnable) {
        const replacements = inv.log.map((entry) => entry.redo(holderNow));
        for (const r of replacements) {
          if (r === undefined) continue;
          successor.set(r.seen, r.after);
          if (followsParts) succeed(r.taken, r.after);
        }
        inv.log = [];
      }
    },
    resolve(inv, cut) {
      const value = drain(evalExpr(cut.request, new Map(), ctxOf(inv, undefined)));
      if (cut.result !== undefined) inv.privates[cut.result] = value;
    },
  });
  for (const k of Object.keys(base.bindings)) bindings[k] = base.bindings[k] as CpuValue;
  return {
    workgroups: nwg[0] * nwg[1] * nwg[2],
    invocations: invocations.length,
    barrierPhases,
    passes,
  };
}

/** What {@link schedulePasses} needs of an invocation. */
export interface Scheduled {
  readonly wid: Vec3;
  readonly privates: Record<string, CpuValue>;
  waiting: boolean;
}

/** The passes of a split entry over `invocations`, in invocation index order, `size` to a
 *  workgroup: release each workgroup whose live invocations all wait at one barrier, run a pass
 *  of the rest (`hooks.pass`: run each, then scatter), then resolve, in index order, the atomic
 *  operation of each invocation that stopped before one (`hooks.resolve`). The phased oracle and
 *  the CPU model of the WebGL2 executor differ only in their memory, which the hooks own.
 *
 *  Throws when the invocations of a workgroup disagree about a barrier, with `dispatch.ts`'s
 *  words. */
export function schedulePasses<I extends Scheduled>(
  plan: PhasePlan,
  invocations: readonly I[],
  size: Vec3,
  hooks: {
    readonly pass: (runnable: readonly I[]) => void;
    readonly resolve: (inv: I, cut: PhaseCut & { kind: 'atomic' }, pc: number) => void;
  },
): { readonly passes: number; readonly barrierPhases: number } {
  return runPasses({
    invocations,
    perGroup: size[0] * size[1] * size[2],
    done: plan.done,
    pcOf: (inv) => inv.privates[plan.pc] as number,
    cutAt: (pc) => plan.cuts.get(pc)?.kind,
    barrierAt: (pc) => {
      const cut = plan.cuts.get(pc);
      const where = cut?.kind === 'barrier' && cut.stmt ? sourceSpanOf(cut.stmt) : undefined;
      return {
        fn: cut?.kind === 'barrier' ? cut.fn : 'barrier',
        line: where === undefined ? 'a line without a span' : `line ${where.line}`,
      };
    },
    pass: hooks.pass,
    resolve: (inv, pc) =>
      hooks.resolve(inv, plan.cuts.get(pc) as PhaseCut & { kind: 'atomic' }, pc),
  });
}
