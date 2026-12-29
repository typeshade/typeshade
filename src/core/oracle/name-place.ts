import type { CpuValue } from '../cpu-runtime.js';
import type { Place } from '../cpu-runtime/column-element.js';

export type NameTable = Record<string, CpuValue>;

type Env = Map<string, CpuValue>;

const store = (table: NameTable, name: string, value: CpuValue): void => {
  table[name] = value;
};

export function holderOf(
  name: string,
  env: Env,
  vars: NameTable,
  bindings: NameTable,
  privates?: NameTable,
): Env | NameTable | undefined {
  if (env.has(name)) return env;
  if (privates !== undefined && name in privates) return privates;
  if (name in vars) return vars;
  return name in bindings ? bindings : undefined;
}

export function readName<C>(
  name: string,
  env: Env,
  vars: NameTable,
  bindings: NameTable,
  missing: (name: string, context: C) => Error,
  context: C,
  privates?: NameTable,
): CpuValue {
  const holder = holderOf(name, env, vars, bindings, privates);
  if (holder === env) return env.get(name) as CpuValue;
  if (holder === undefined) throw missing(name, context);
  return (holder as NameTable)[name] as CpuValue;
}

export function writeName(
  name: string,
  value: CpuValue,
  env: Env,
  vars: NameTable,
  bindings: NameTable,
  write = store,
  privates?: NameTable,
): void {
  const holder = holderOf(name, env, vars, bindings, privates);
  if (holder === env) env.set(name, value);
  else write((holder ?? bindings) as NameTable, name, value);
}

export function namePlace(
  name: string,
  env: Env,
  vars: NameTable,
  bindings: NameTable,
  missing: (name: string) => Error,
  write = store,
  privates?: NameTable,
): Place {
  const holder = holderOf(name, env, vars, bindings, privates);
  if (holder === env)
    return { get: () => env.get(name) as CpuValue, set: (v) => void env.set(name, v) };
  const table = (holder ?? bindings) as NameTable;
  return {
    get: () => {
      if (!(name in table)) throw missing(name);
      return table[name] as CpuValue;
    },
    set: (v) => write(table, name, v),
  };
}
