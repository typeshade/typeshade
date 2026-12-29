import type { CpuValue } from '../cpu-runtime.js';
import type { Place } from '../cpu-runtime/column-element.js';

export type NameTable = Record<string, CpuValue>;

type Env = Map<string, CpuValue>;

const store = (table: NameTable, name: string, value: CpuValue): void => {
  table[name] = value;
};

function tableOf(
  name: string,
  vars: NameTable,
  bindings: NameTable,
  privates?: NameTable,
): NameTable | undefined {
  if (name in bindings) return bindings;
  if (privates !== undefined && name in privates) return privates;
  return name in vars ? vars : undefined;
}

export const holderOf = (
  name: string,
  env: Env,
  vars: NameTable,
  bindings: NameTable,
  privates?: NameTable,
): Env | NameTable | undefined => (env.has(name) ? env : tableOf(name, vars, bindings, privates));

export function readName<C>(
  name: string,
  env: Env,
  vars: NameTable,
  bindings: NameTable,
  missing: (name: string, context: C) => Error,
  context: C,
  privates?: NameTable,
): CpuValue {
  const local = env.get(name);
  if (local !== undefined || env.has(name)) return local as CpuValue;
  const table = tableOf(name, vars, bindings, privates);
  if (table === undefined) throw missing(name, context);
  return table[name] as CpuValue;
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
