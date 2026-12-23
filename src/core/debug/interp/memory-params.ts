import type { CpuValue } from '../../cpu-runtime.js';
import type { Expr, FuncDecl } from '../../ir/index.js';
import { setMemoryNames } from './memory-names.js';
import { isMemoryRoot } from './memory-writes.js';
import { rootName } from './stub-marks.js';
import type { StepCtx } from './types.js';

export interface ReturnedObjects {
  values: readonly CpuValue[];
  readonly inMemory: readonly boolean[];
}

export const returnedObjects = (
  args: readonly Expr[],
  env: Map<string, CpuValue>,
  ctx: StepCtx,
): ReturnedObjects => ({
  values: [],
  inMemory: args.map((a) => isMemoryRoot(rootName(a), env, ctx)),
});

export function nameMemory(
  env: Map<string, CpuValue>,
  params: FuncDecl['params'],
  inMemory: readonly boolean[],
): void {
  const names = params.filter((p, i) => p.mode === 'inout' && inMemory[i]).map((p) => p.name);
  setMemoryNames(env, new Set(names));
}
