import type { CpuValue } from '../cpu-runtime.js';
import type { Place } from '../cpu-runtime/column-element.js';

export type NameTable = Record<string, CpuValue>;

const store = (table: NameTable, name: string, value: CpuValue): void => {
  table[name] = value;
};

export function namePlace(
  name: string,
  env: Map<string, CpuValue>,
  variables: readonly NameTable[],
  bindings: NameTable,
  missing: (name: string) => Error,
  write = store,
): Place {
  if (env.has(name))
    return { get: () => env.get(name) as CpuValue, set: (v) => void env.set(name, v) };
  const table = variables.find((t) => name in t) ?? bindings;
  return {
    get: () => {
      if (!(name in table)) throw missing(name);
      return table[name] as CpuValue;
    },
    set: (v) => write(table, name, v),
  };
}
