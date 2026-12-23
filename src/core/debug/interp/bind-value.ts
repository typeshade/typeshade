import { type CpuValue, cloneValue, isAggregateType } from '../../cpu-runtime.js';
import type { ShaderType } from '../../ir/index.js';

export function bindValue(v: CpuValue, t: ShaderType): CpuValue {
  return isAggregateType(t) ? cloneValue(v) : v;
}
