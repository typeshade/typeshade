// ═══ The runtime the generated CPU code closes over ═══
//
// `cpu-codegen.ts` turns each function of a module into JavaScript source that reads every
// operation off one object, the factory's `$`. This file builds that object, and only that:
// it imports the op library (`cpu-runtime.ts`) and nothing that generates code. Two callers
// build one. `compileModuleJs` builds it next to the code it hands to `new Function`, and a
// module the Vite plugin generates (`src/compiler/ts/host-face.ts`) builds it through
// `typeshade/runtime`, so an application that imports a `.shade.ts` ships the op library and
// not the generator (Rule 11.7).

import type { HostRun } from './host-externs.js';
import { cpuTextureCall } from './cpu-texture.js';
import type { CmpOp } from './ir/nodes.js';
import { consoleArgs, type ConsoleMethod, type ConsoleSink } from './console.js';
import type { SourceSpan } from './ir/span.js';
import { nameTable } from './name-table.js';
import type { Componentwise } from './cpu-runtime/builtin-tables.js';
import { cloneValue, inoutReturn, type Builtin, type CpuValue } from './cpu-runtime/values.js';
import { applyBin, compareValues, selectComponents } from './cpu-runtime/operators.js';
import {
  matVec,
  matMul,
  matVecShaped,
  matMulShaped,
  vecMatShaped,
  matColumn,
  matTransposeShaped,
  setMatColumn,
  setMatElement,
} from './cpu-runtime/matrix.js';
import { elementAt, hasSlot, outsideElement } from './cpu-runtime/element-write.js';
import { GPU_STUBS } from './cpu-runtime/gpu-stubs.js';
import {
  convertComponent,
  convertComponents,
  f32ToI32Sat,
  f32ToU32Sat,
  wrapValue,
} from './cpu-runtime/convert.js';
import { bitBuiltin } from './cpu-runtime/bit-builtins.js';
import { atomicStep, intDiv, intRem, type NumKind } from './scalar-arith.js';
import { barrierOutsideDispatch } from './barrier-error.js';
import { kernelTree, ScatterRun } from './kernel-tree.js';

/** The runtime object closed over by every generated fn (the factory's `$`). */
export interface CodegenRuntime {
  host?: HostRun | undefined;
  applyBin: typeof applyBin;
  matVec: typeof matVec;
  matMul: typeof matMul;
  matVecShaped: typeof matVecShaped;
  matColumn: typeof matColumn;
  matTransposeShaped: typeof matTransposeShaped;
  setMatColumn: typeof setMatColumn;
  setMatElement: typeof setMatElement;
  elementAt: typeof elementAt;
  outsideElement: typeof outsideElement;
  matMulShaped: typeof matMulShaped;
  vecMatShaped: typeof vecMatShaped;
  B: Readonly<Record<string, Builtin>>;
  /** The per-component builtins, whose `lane` function the generated code calls once per
   *  component of a vector, and once on a scalar (`COMPONENTWISE`, cpu-runtime.ts). */
  L: Readonly<Record<string, Componentwise>>;
  bindings: Record<string, CpuValue>;
  /** Selected pipeline specialization constants, when the CPU module was built with them. */
  overrides: Readonly<Record<string, CpuValue>>;
  /** The module variables by name (roadmap 0.2 item 5); see `ModCtx.varNames`. */
  vars: Record<string, CpuValue>;
  /** name → resolved impl (compiled fn or interpreter fallback). Populated after
   *  both halves are built so cross-fn calls see the final table. */
  F: Record<string, (...a: CpuValue[]) => CpuValue>;
  splat: (n: number, v: number) => number[];
  swiz: (a: number[], idx: number[]) => number[];
  negVec: (a: number[]) => number[];
  /** An integer vector wrapped into its type (`wrapValue`): a negation's or a builtin's. */
  wrap: (v: CpuValue, kind: NumKind) => CpuValue;
  /** A componentwise comparison of two vectors, and a per-component select (§27). */
  cmpVec: (cop: CmpOp, a: CpuValue, b: CpuValue, f32: boolean) => CpuValue;
  /** One of the kind-dependent bit builtins (§10) on already-evaluated arguments. */
  bit: (fn: string, kind: 'u32' | 'i32', args: CpuValue[]) => CpuValue;
  selVec: (cond: readonly CpuValue[], ifTrue: CpuValue, ifFalse: CpuValue) => CpuValue;
  gpuStub: (name: string, ...args: CpuValue[]) => CpuValue;
  /** The invocation the call layer's CPU tier is running, which each `console.*` event it
   *  delivers carries: the `global_invocation_id` of a dispatch, the pixel `[x, y, 0]` of a
   *  draw. Undefined outside them, as for a helper the host calls (surface §66). */
  invocation: readonly number[] | undefined;
  console: (
    method: string,
    args: CpuValue[],
    span?: unknown,
    labels?: readonly (string | number)[],
    tableRows?: number,
  ) => void;
  /** One atomic builtin on `base[key]` (roadmap 0.2 item 4): read, `atomicStep`, write back. */
  atomicAt: (
    fn: string,
    base: CpuValue,
    key: string | number,
    arg: number,
    kind: NumKind,
    store?: number,
    extent?: number,
  ) => CpuValue;
  /** A barrier reached by a directly called invocation: throws, naming `dispatch`. */
  barrier: (fn: string) => never;
  /** The same on a JS local, through the getter and setter the generated code closes over. */
  atomicRef: (
    fn: string,
    get: () => CpuValue,
    set: (v: CpuValue) => void,
    arg: number,
    kind: NumKind,
    store?: number,
  ) => CpuValue;
  /** WGSL saturating f32→u32/i32 (float sources only — see cpu-runtime). */
  u32Sat: typeof f32ToU32Sat;
  i32Sat: typeof f32ToI32Sat;
  /** WGSL integer `/` and `%` (X-GIS #2274) — the SAME helpers `scalarBin` calls. */
  intDiv: typeof intDiv;
  intRem: typeof intRem;
  /** Aggregate copy at a `let` / `var` binding — the SAME helper the interpreter calls. */
  clone: typeof cloneValue;
  absent: (zero: CpuValue) => CpuValue;
  inout: typeof inoutReturn;
  /** Element-converting vector constructor components — the SAME helpers the interpreter's
   *  `construct` case calls, so the two CPU backends convert identically. */
  cvt: typeof convertComponent;
  cvtVec: typeof convertComponents;
  /** A kernel function's reduction, folded in the tree order (Rule 7.2) — the SAME helper the
   *  interpreter calls. */
  tree: typeof kernelTree;
  /** A kernel loop's scatter-add run (change 0056, option C), the SAME class the oracle and the
   *  stepper use. */
  scatter: (arrays: number[][], f32: boolean) => ScatterRun;
}

/** What the runtime is built with: whether a GPU-only intrinsic answers a placeholder (the
 *  `gpuStubs` of `compileModule`) and where a `console.*` call goes. */
export interface CodegenRuntimeOptions {
  readonly gpuStubs?: boolean;
  readonly consoleSink?: ConsoleSink | undefined;
  readonly overrides?: Readonly<Record<string, CpuValue>>;
}

function absentArray(zero: CpuValue): CpuValue {
  return new Proxy([], {
    get: (target, key, receiver) =>
      typeof key === 'string' && /^\d+$/.test(key)
        ? cloneValue(zero)
        : Reflect.get(target, key, receiver),
  }) as unknown as CpuValue;
}

export interface CodegenTables {
  readonly B: Readonly<Record<string, Builtin>>;
  readonly L: Readonly<Record<string, Componentwise>>;
}

/** A fresh runtime for one generated module: its own binding, variable and function tables. */
export function createRuntimeOver(
  tables: CodegenTables,
  opts?: CodegenRuntimeOptions,
): CodegenRuntime {
  return {
    applyBin,
    matVec,
    matMul,
    matVecShaped,
    matMulShaped,
    vecMatShaped,
    matColumn,
    matTransposeShaped,
    setMatColumn,
    setMatElement,
    elementAt,
    outsideElement,
    B: tables.B,
    L: tables.L,
    bindings: nameTable(),
    overrides: nameTable(opts?.overrides),
    vars: nameTable(),
    F: nameTable(),
    splat: (n, v) => new Array(n).fill(v),
    swiz: (a, idx) => idx.map((i) => a[i]!),
    negVec: (a) => a.map((v) => -v),
    wrap: wrapValue,
    cmpVec: compareValues,
    bit: (fn, kind, args) => bitBuiltin(fn, args, kind),
    selVec: selectComponents,
    u32Sat: f32ToU32Sat,
    i32Sat: f32ToI32Sat,
    atomicAt: (fn, base, key, arg, kind, store, extent) => {
      const obj = base as unknown as Record<string | number, CpuValue>;
      const outside = typeof key === 'number' && !hasSlot(base, key, extent);
      const old = outside
        ? outsideElement(base as unknown as CpuValue[], extent, () => 0)
        : obj[key];
      const step = atomicStep(fn, old as number, arg, kind, store);
      if (fn !== 'atomicLoad' && !outside) obj[key] = step.next;
      return step.result;
    },
    atomicRef: (fn, get, set, arg, kind, store) => {
      const step = atomicStep(fn, get() as number, arg, kind, store);
      if (fn !== 'atomicLoad') set(step.next);
      return step.result;
    },
    barrier: (fn) => {
      throw barrierOutsideDispatch(fn);
    },
    clone: cloneValue,
    absent: absentArray,
    inout: inoutReturn,
    cvt: convertComponent,
    cvtVec: convertComponents,
    tree: kernelTree,
    scatter: (arrays, f32) => new ScatterRun(arrays, f32),
    intDiv,
    intRem,
    gpuStub: (name, ...args) => {
      // A texture of the CPU tier's memory is read and written there (change 0077).
      const real = cpuTextureCall(name, args);
      if (real !== undefined) return real;
      if (!(opts?.gpuStubs ?? false))
        throw new Error(
          `typeshade/cpu: '${name}' is not supported yet on the CPU tier (Rule 8.24); pass compileModule(m, { gpuStubs: true }) to accept placeholder values (X-GIS #763 O3)`,
        );
      return GPU_STUBS[name]!(...args);
    },
    invocation: undefined,
    console(method, args, span, labels, tableRows) {
      opts?.consoleSink?.({
        method: method as ConsoleMethod,
        args: consoleArgs(args, labels, tableRows),
        span: typeof span === 'string' ? JSON.parse(span) : (span as SourceSpan | undefined),
        ...(this.invocation !== undefined ? { invocation: [...this.invocation] } : {}),
      });
    },
  };
}
