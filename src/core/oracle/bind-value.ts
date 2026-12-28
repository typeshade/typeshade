import type { ShaderType } from '../ir/index.js';
import { cloneValue, isAggregateType, type CpuValue } from '../cpu-runtime.js';

export function bindValue(v: CpuValue, t: ShaderType): CpuValue {
  return isAggregateType(t) ? cloneValue(v) : v;
}
