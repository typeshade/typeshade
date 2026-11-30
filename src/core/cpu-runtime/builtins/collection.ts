import { type Builtin, type CpuValue, cloneValue } from '../values.js';
import { PUSHED_BUILTINS, pushOnto } from '../../pushed-index.js';

export const collectionBuiltins: Record<string, Builtin> = {
  arrayLength: (xs) => (xs as readonly CpuValue[]).length,
  push: (xs, v) => pushOnto(xs as CpuValue[], v),
  ...PUSHED_BUILTINS,
  collectionAdd: (s, k) => {
    (s as unknown as Set<number>).add(k as number);
    return undefined as unknown as CpuValue;
  },
  collectionSet: (m, k, v) => {
    (m as unknown as Map<number, CpuValue>).set(k as number, cloneValue(v));
    return undefined as unknown as CpuValue;
  },
  collectionHas: (c, k) => (c as unknown as Set<number>).has(k as number),
  collectionGet: (m, k) => cloneValue((m as unknown as Map<number, CpuValue>).get(k as number)!),
  collectionSize: (c) => (c as unknown as Set<number>).size,
};
