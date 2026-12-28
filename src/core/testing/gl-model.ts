// Why: the CPU tier reads no texture, so an entry that binds a sampled or a storage texture is held
// to WebGPU by the compile gate's program cases (`scripts/compute-case.ts`), not by this model.

import { atomicStep, zeroOf, type CpuValue } from '../cpu-runtime.js';
import { stageOf, type ModuleDecl } from '../ir/index.js';
import { Packer } from './gl-model/packer.js';
import { storeWide, type WideWord } from '../scalar-arith.js';
import { validate } from '../passes/validate.js';
import { autoVars } from '../passes/opt/index.js';
import { froundF32 } from '../passes/precision.js';
import { splitPhases } from '../passes/phase-split.js';
import { liftConstants } from '../passes/const-expr.js';
import { lowerMemoryWords, type WordPlan } from '../passes/memory-words.js';
import { evalExpr, makeCtx, runFunction, type StepCtx } from '../debug/interp.js';
import { drain } from '../debug/interp/drain.js';
import { dispatchEach, type WorkgroupCount } from '../debug/dispatch.js';
import { schedulePasses, type Scheduled, type Vec3 } from '../debug/phased.js';

/** What a run of the model did. */
export interface GlModelReport {
  readonly passes: number;
  readonly barrierPhases: number;
  /** The most words one invocation's log held in one pass. */
  readonly maxLogWords: number;
}

interface ModelInvocation extends Scheduled {
  readonly workgroup: number;
  readonly args: CpuValue[];
  readonly gid: Vec3;
}

/** Split `entry` of `m`, rewrite its memory to words, and run it over `workgroups` as the GL
 *  executor will, against `bindings`, which it writes back in place (arrays and objects) or
 *  replaces (a scalar). */
export function runGlModel(
  m: ModuleDecl,
  entry: string,
  workgroups: WorkgroupCount,
  bindings: Record<string, CpuValue>,
  opts?: { readonly precision?: 'f32' | 'f64'; readonly logEntries?: number },
): GlModelReport {
  validate(m);
  let prepared = autoVars(liftConstants(m));
  if (opts?.precision !== 'f64') prepared = froundF32(prepared);
  const decl0 = prepared.funcs.find((f) => f.name === entry);
  if (decl0 === undefined || stageOf(decl0) !== 'compute') {
    throw new Error(`gl-model: "${entry}" is not a @compute entry`);
  }
  const logEntries = opts?.logEntries ?? 4;
  const plan: WordPlan = lowerMemoryWords(splitPhases(prepared, entry, { logEntries }));
  const pm = plan.module;
  const decl = pm.funcs.find((f) => f.name === entry)!;
  const structs = new Map(pm.structs.map((s) => [s.name, s]));
  const packer = new Packer(structs);

  // Memory: a storage root once, a workgroup root once per workgroup.
  const nwg: Vec3 = typeof workgroups === 'number' ? [workgroups, 1, 1] : workgroups;
  const groups = nwg[0] * nwg[1] * nwg[2];
  const memory: Uint32Array[][] = plan.roots.map((r) => {
    if (r.space === 'storage') {
      const v = bindings[r.name];
      if (v === undefined) throw new Error(`gl-model: no value for binding '${r.name}'`);
      const words = new Uint32Array(packer.words(r.type, v));
      packer.pack(r.type, v, words, 0);
      return [words];
    }
    return Array.from({ length: groups }, () => new Uint32Array(r.fixed));
  });
  const lengths: Record<string, number> = {};
  for (const r of plan.roots) {
    if (r.space !== 'storage' || r.stride === 0) continue;
    lengths[`_phx_len_${r.name}`] =
      (memory[plan.roots.indexOf(r)]![0]!.length - r.fixed) / r.stride;
  }
  const mem = (root: number, workgroup: number): Uint32Array => {
    const per = memory[root]!;
    return per.length === 1 ? per[0]! : per[workgroup]!;
  };

  const base = makeCtx(pm, false);
  for (const [k, v] of Object.entries(bindings)) {
    if (!plan.roots.some((r) => r.name === k)) base.bindings[k] = v;
  }
  const privatesOf = (): Record<string, CpuValue> => {
    const out: Record<string, CpuValue> = {};
    for (const v of pm.vars ?? []) {
      if (v.space !== 'private') continue;
      out[v.name] = v.init
        ? drain(evalExpr(v.init, new Map(), base))
        : zeroOf(v.type, base.structs);
    }
    return Object.assign(out, lengths);
  };
  const invocations: ModelInvocation[] = [];
  let w = -1;
  dispatchEach(
    decl,
    workgroups,
    () => w++,
    (args, gid) => {
      invocations.push({
        workgroup: w,
        wid: [w, 0, 0],
        gid,
        args,
        privates: privatesOf(),
        waiting: false,
      });
    },
  );
  const perGroup = invocations.length / groups;
  const shape: Vec3 = [perGroup, 1, 1];

  let maxLogWords = 0;
  const ctxOf = (inv: ModelInvocation, log?: [number, number, number][]): StepCtx => ({
    ...base,
    privates: inv.privates,
    words: {
      load: (root, word) => {
        if (word >= mem(root, inv.workgroup).length) return 0;
        if (log !== undefined) {
          for (let i = log.length - 1; i >= 0; i--) {
            const e = log[i]!;
            if (e[0] === root && e[1] === word) return e[2];
          }
        }
        return mem(root, inv.workgroup)[word]!;
      },
      store: (root, word, bits) => {
        if (log === undefined) throw new Error('gl-model: a store outside a pass');
        if (word < mem(root, inv.workgroup).length) log.push([root, word, bits >>> 0]);
      },
    },
    frames: [],
    stubbed: new Set<string>(),
    stubHits: 0,
  });
  const logs = new Map<ModelInvocation, [number, number, number][]>();
  const { passes, barrierPhases } = schedulePasses(plan, invocations, shape, {
    pass(runnable) {
      for (const inv of runnable) {
        const log: [number, number, number][] = [];
        drain(runFunction(decl, inv.args, undefined, ctxOf(inv, log)));
        if (log.length > logEntries * 4) {
          throw new Error(`gl-model: one pass wrote ${log.length} words, more than the log holds`);
        }
        maxLogWords = Math.max(maxLogWords, log.length);
        logs.set(inv, log);
      }
      for (const inv of runnable) {
        for (const [root, word, bits] of logs.get(inv) ?? []) mem(root, inv.workgroup)[word] = bits;
      }
      logs.clear();
    },
    resolve(inv, _cut, pc) {
      const req = plan.requests.get(pc)!;
      const ctx = ctxOf(inv);
      const word = drain(evalExpr(req.word, new Map(), ctx)) as number;
      const ops = req.operands.map((o) => drain(evalExpr(o, new Map(), ctx)) as number);
      const cell = mem(req.root, inv.workgroup);
      if (req.elem === 'vec2u') return storeWide(cell, word, req.fn, ops[0] as unknown as WideWord);
      const old = req.elem === 'i32' ? cell[word]! | 0 : cell[word]!;
      const step = atomicStep(req.fn, old, ops[0] ?? 0, req.elem, ops[1]);
      if (req.fn !== 'atomicLoad') cell[word] = step.next >>> 0;
      if (req.result === undefined) return;
      const none = req.fn === 'atomicCompareExchangeWeak' ? { old_value: 0, exchanged: false } : 0;
      inv.privates[req.result] = word < cell.length ? step.result : none;
    },
  });

  for (const r of plan.roots) {
    if (r.space !== 'storage') continue;
    const v = packer.unpack(r.type, mem(plan.roots.indexOf(r), 0), 0, bindings[r.name]!);
    if (Array.isArray(bindings[r.name])) {
      (bindings[r.name] as CpuValue[]).splice(0, (v as CpuValue[]).length, ...(v as CpuValue[]));
    } else bindings[r.name] = v;
  }
  return { passes, barrierPhases, maxLogWords };
}

/** The std430 words of each storage binding of `m` in `bindings`, as the GL executor takes
 *  them. */
export function storageWords(
  m: ModuleDecl,
  bindings: Record<string, CpuValue>,
): Record<string, Uint32Array> {
  const packer = new Packer(new Map(m.structs.map((s) => [s.name, s])));
  const out: Record<string, Uint32Array> = {};
  for (const b of m.bindings) {
    if (b.space !== 'storage') continue;
    const v = bindings[b.name]!;
    const words = new Uint32Array(packer.words(b.type, v));
    packer.pack(b.type, v, words, 0);
    out[b.name] = words;
  }
  return out;
}

/** For each storage binding of `m` in `bindings`, which of its words hold an `f32`. */
export function storageFloats(
  m: ModuleDecl,
  bindings: Record<string, CpuValue>,
): Record<string, Uint8Array> {
  const packer = new Packer(new Map(m.structs.map((s) => [s.name, s])));
  const out: Record<string, Uint8Array> = {};
  for (const b of m.bindings) {
    if (b.space !== 'storage') continue;
    const v = bindings[b.name]!;
    const mask = new Uint8Array(packer.words(b.type, v));
    packer.floats(b.type, v, mask, 0);
    out[b.name] = mask;
  }
  return out;
}
