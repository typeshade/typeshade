import { compile } from '../compiler/ts/compile.js';
import { renderPart } from '../compiler/ts/render-part.js';
import { lowerForGlsl } from '../core/backends/glsl/lowering.js';
import { wgslBackend } from '../core/backends/wgsl.js';
import { GPU_STUBS } from '../core/cpu-runtime/gpu-stubs.js';
import { BUILTINS, type CpuValue } from '../core/cpu-runtime.js';
import { lowerForBackend } from '../core/emit.js';
import {
  stageOf,
  type Expr,
  type FuncDecl,
  type ModuleDecl,
  type ShaderType,
} from '../core/ir/index.js';
import { typeKey } from '../core/ir/types.js';
import { compileModule } from '../core/oracle.js';
import { mapModuleExprs } from '../core/passes/opt/ir-transform.js';

const COUNTED = /^texture(?:Sample|Load|Gather)/;

export function randomNumbers(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function valueOf(type: ShaderType, module: ModuleDecl, random: () => number): CpuValue {
  const lane = (of: string): number =>
    of === 'f32' ? random() * 6 - 2 : Math.floor(random() * 14) - (of === 'i32' ? 1 : 0);
  switch (type.kind) {
    case 'scalar':
      return type.scalar === 'bool' ? random() < 0.5 : lane(type.scalar);
    case 'vec':
      return Array.from({ length: type.n }, () => lane(type.elem));
    case 'mat':
      return Array.from({ length: type.cols * type.rows }, () => lane('f32'));
    case 'array':
      return Array.from({ length: type.size ?? 16 }, () =>
        valueOf(type.elem, module, random),
      ) as CpuValue;
    case 'struct': {
      const { fields } = module.structs.find((s) => s.name === type.name)!;
      return Object.fromEntries(
        fields.map((f) => [f.name, valueOf(f.type, module, random)]),
      ) as CpuValue;
    }
    default:
      return 0;
  }
}

function withBothArmsOfSelect(module: ModuleDecl): ModuleDecl {
  const pickers = new Map<string, FuncDecl>();
  const pickerFor = (e: Extract<Expr, { op: 'select' }>): FuncDecl => {
    const key = `${typeKey(e.type)} ${typeKey(e.cond.type)}`;
    const known = pickers.get(key);
    if (known !== undefined) return known;
    const param = (name: string, type: ShaderType): Expr => ({ op: 'param', type, name });
    const picker: FuncDecl = {
      name: `pick_${String(pickers.size)}`,
      params: [
        { name: 'no', type: e.type },
        { name: 'yes', type: e.type },
        { name: 'which', type: e.cond.type },
      ],
      ret: e.type,
      body: [
        {
          s: 'return',
          expr: {
            op: 'select',
            type: e.type,
            cond: param('which', e.cond.type),
            ifTrue: param('yes', e.type),
            ifFalse: param('no', e.type),
          },
        },
      ],
    };
    pickers.set(key, picker);
    return picker;
  };
  const called = mapModuleExprs(module, (e) =>
    e.op === 'select'
      ? {
          op: 'call',
          type: e.type,
          fn: pickerFor(e).name,
          args: [e.ifFalse, e.ifTrue, e.cond],
        }
      : e,
  );
  return { ...called, funcs: [...pickers.values(), ...called.funcs] };
}

type Builtin = (typeof GPU_STUBS)[string];

export function countingTheReads<T>(random: () => number, run: (count: () => number) => T): T {
  let reads = 0;
  const counted = (table: Record<string, Builtin>, name: string, answer: Builtin): (() => void) => {
    const before = table[name]!;
    table[name] = (...args) => {
      reads++;
      return answer(...args);
    };
    return () => {
      table[name] = before;
    };
  };
  const restore = Object.entries(GPU_STUBS)
    .filter(([name]) => COUNTED.test(name))
    .map(([name, stub]) =>
      counted(GPU_STUBS, name, (...args) => {
        const value = stub(...args);
        return Array.isArray(value) ? value.map(() => random() * 2) : random();
      }),
    );
  restore.push(counted(BUILTINS, 'f64Guard', () => 1));
  try {
    return run(() => {
      const now = reads;
      reads = 0;
      return now;
    });
  } finally {
    for (const undo of restore) undo();
  }
}

export type LoweredTarget = 'wgsl' | 'glsl';

export function readsObserved(
  module: ModuleDecl,
  entryName: string,
  target: LoweredTarget,
  runs: number,
): readonly number[] {
  const lowered =
    target === 'wgsl'
      ? withBothArmsOfSelect(lowerForBackend(module, wgslBackend))
      : lowerForGlsl(renderPart(module));
  const cpu = compileModule(lowered, { gpuStubs: true, precision: 'f32' });
  const at = module.funcs.filter((f) => stageOf(f) !== undefined);
  const which = at.findIndex((f) => f.name === entryName);
  const entry = lowered.funcs.filter((f) => stageOf(f) !== undefined)[which]!;
  const random = randomNumbers(7);
  return countingTheReads(random, (count) =>
    Array.from({ length: runs }, () => {
      for (const b of lowered.bindings) cpu.setBinding(b.name, valueOf(b.type, lowered, random));
      count();
      cpu.fns[entry.name]!(...entry.params.map((p) => valueOf(p.type, lowered, random)));
      return count();
    }),
  );
}

export function observedIn(
  source: string,
  target: LoweredTarget,
  runs = 200,
): readonly [fewest: number, most: number] {
  const { module } = compile(source, { fileName: '/p/a.shade.ts' });
  const entry = module.funcs.find((f) => stageOf(f) !== undefined)!;
  const seen = readsObserved(module, entry.name, target, runs);
  return [Math.min(...seen), Math.max(...seen)];
}
