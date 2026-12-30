import { createCodegenRuntime, type CodegenRuntime } from '../cpu-codegen-full-runtime.js';
import { generateModuleJs } from '../cpu-codegen.js';
import { zeroOf, type CpuValue } from '../cpu-runtime.js';
import type { HostDefinitions } from '../host-definitions.js';
import type { Expr, ModuleDecl, StructDecl } from '../ir/index.js';
import { nameTable } from '../name-table.js';
import { hostCalls } from './host-calls.js';
import { DISCARDED, ENTERED, markBranches, REACHED, type Mark } from './marks.js';
import { standIn, type Effects } from './stand-ins.js';

export const RUN_LIMIT = 100_000;

export interface Finished {
  readonly value: unknown;
  readonly discarded: boolean;
  readonly effects: Effects;
  readonly inout: readonly CpuValue[];
}

export interface Machine {
  readonly marks: readonly Mark[];
  readonly reached: ReadonlySet<number>;
  readonly unbuilt: ReadonlySet<string>;
  readonly turns: () => number;
  set(bindings: Record<string, CpuValue>, vars: Record<string, CpuValue>): void;
  initialValues(): Record<string, CpuValue>;
  run(name: string, args: CpuValue[]): Finished;
  binding(name: string): CpuValue | undefined;
  variable(name: string): CpuValue | undefined;
}

class Discarded {}

class TooLong extends Error {
  constructor() {
    super(`it did not end within ${String(RUN_LIMIT)} turns of loops and branches`);
  }
}

export function machineFor(
  m: ModuleDecl,
  isWrittenSelect: (e: Expr) => boolean,
  given?: HostDefinitions,
): Machine {
  const { module, marks } = markBranches(m, isWrittenSelect);
  const generated = generateModuleJs(module, { precision: 'f32' });
  const structs: ReadonlyMap<string, StructDecl> = new Map(
    generated.module.structs.map((s) => [s.name, s]),
  );
  const overrides = new Map((m.overrides ?? []).map((o) => [o.name, o.default as CpuValue]));
  const runtime = createCodegenRuntime({ gpuStubs: true });
  const reached = new Set<number>();
  let turns = 0;
  let effects: Effects = { standIn: false, stores: new Map() };
  runtime.gpuStub = (name, ...args) => standIn(name, args, effects);
  const turn = (): void => {
    if (++turns > RUN_LIMIT) throw new TooLong();
  };
  const reach = (id: CpuValue): void => {
    reached.add(id as number);
    turn();
  };
  const discard = (): never => {
    throw new Discarded();
  };
  const factory = new Function('$', generated.factorySource) as (
    $: CodegenRuntime,
  ) => Record<string, (...args: CpuValue[]) => CpuValue>;
  const built = factory(runtime);
  const table = nameTable<(...args: CpuValue[]) => CpuValue>();
  Object.assign(table, built);
  table[REACHED] = (id, value) => {
    reach(id!);
    return value!;
  };
  table[ENTERED] = (id) => {
    reach(id!);
    return 0;
  };
  table[DISCARDED] = discard;
  runtime.F = table;
  if (given !== undefined)
    runtime.host = hostCalls(given, {
      stub: (name, ...args) => standIn(name, args, effects),
      builtins: (own) => {
        own[REACHED] = (_, value) => {
          turn();
          return value!;
        };
        own[ENTERED] = () => {
          turn();
          return 0;
        };
        own[DISCARDED] = discard;
      },
    });
  const zeroedVars = (): Record<string, CpuValue> => {
    const out: Record<string, CpuValue> = {};
    for (const v of generated.module.vars ?? []) out[v.name] = zeroOf(v.type, structs, overrides);
    return out;
  };
  return {
    marks,
    reached,
    unbuilt: new Set(generated.fallbacks),
    turns: () => turns,
    initialValues() {
      runtime.vars = Object.assign(nameTable<CpuValue>(), zeroedVars());
      (built['$initPrivates'] as (() => void) | undefined)?.();
      return { ...runtime.vars };
    },
    binding: (name) => runtime.bindings[name],
    variable: (name) => runtime.vars[name],
    set(bindings, vars) {
      runtime.bindings = Object.assign(nameTable<CpuValue>(), bindings);
      runtime.vars = Object.assign(nameTable<CpuValue>(), vars);
    },
    run(name, args) {
      turns = 0;
      effects = { standIn: false, stores: new Map() };
      runtime.inout.values = [];
      let value: unknown;
      let discarded = false;
      try {
        value = table[name]!(...args);
      } catch (error) {
        if (!(error instanceof Discarded)) throw error;
        discarded = true;
      }
      return { value, discarded, effects, inout: runtime.inout.values };
    },
  };
}
