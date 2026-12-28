import type { CpuValue } from '../../cpu-runtime.js';

const memoryNamesOf = new WeakMap<Map<string, CpuValue>, ReadonlySet<string>>();

export function setMemoryNames(env: Map<string, CpuValue>, names: ReadonlySet<string>): void {
  memoryNamesOf.set(env, names);
}

export const namesMemory = (env: Map<string, CpuValue>, name: string): boolean =>
  memoryNamesOf.get(env)?.has(name) === true;
