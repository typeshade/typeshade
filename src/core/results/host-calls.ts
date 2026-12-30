import { createCodegenRuntime, type CodegenRuntime } from '../cpu-codegen-full-runtime.js';
import { generateModuleJs } from '../cpu-codegen.js';
import { cloneValue, zeroOf, type CpuValue } from '../cpu-runtime.js';
import type { HostDefinitions } from '../host-definitions.js';
import type { HostRun } from '../host-externs.js';
import { authoredOf } from '../host-spelling.js';
import { noHostValue } from '../host-value-error.js';
import type { ConstDecl, FuncDecl, ModuleDecl } from '../ir/index.js';
import { nameTable } from '../name-table.js';
import { markBranches } from './marks.js';

export interface Hooks {
  readonly stub: CodegenRuntime['gpuStub'];
  readonly builtins: (table: Record<string, (...args: CpuValue[]) => CpuValue>) => void;
}

const valueGetter = (name: string): string => `host:value:${name}`;

const getterOf = (c: ConstDecl): FuncDecl => ({
  name: valueGetter(c.name),
  params: [],
  ret: c.type,
  body: [{ s: 'return', expr: { op: 'constref', type: c.type, name: c.name } }],
});

function withGetters(given: HostDefinitions): ModuleDecl {
  const wanted = new Set(given.values.values());
  const getters = given.module.consts.filter((c) => wanted.has(c.name)).map(getterOf);
  return { ...given.module, funcs: [...given.module.funcs, ...getters] };
}

export function hostCalls(given: HostDefinitions, hooks: Hooks): HostRun {
  const { module } = markBranches(withGetters(given), () => true);
  const generated = generateModuleJs(module, { precision: 'f32' });
  const runtime = createCodegenRuntime({ gpuStubs: true });
  runtime.gpuStub = hooks.stub;
  const factory = new Function('$', generated.factorySource) as (
    $: CodegenRuntime,
  ) => Record<string, (...args: CpuValue[]) => CpuValue>;
  const built = factory(runtime);
  const table = nameTable<(...args: CpuValue[]) => CpuValue>();
  Object.assign(table, built);
  hooks.builtins(table);
  runtime.F = table;
  const unbuilt = new Set(generated.fallbacks);
  const structs = new Map(generated.module.structs.map((s) => [s.name, s]));
  const fresh = (): void => {
    const vars = nameTable<CpuValue>();
    for (const v of generated.module.vars ?? []) vars[v.name] = zeroOf(v.type, structs, new Map());
    runtime.vars = vars;
    (built['$initPrivates'] as (() => void) | undefined)?.();
  };
  const invoke = (name: string, args: CpuValue[]): CpuValue => {
    if (unbuilt.has(name)) throw new Error(`this command cannot build the CPU code of ${name}`);
    fresh();
    return cloneValue(table[name]!(...args));
  };
  return {
    call(name, args) {
      const own = given.functions.get(authoredOf(name));
      if (own === undefined) throw new Error(noHostValue('cpu', 'function', name));
      return invoke(own, args.map(cloneValue));
    },
    read(name) {
      const own = given.values.get(authoredOf(name));
      if (own === undefined) throw new Error(noHostValue('cpu', 'global', name));
      return invoke(valueGetter(own), []);
    },
    check: () => {},
    expect: () => {},
  };
}
