import { zeroOf, type CpuValue } from '../cpu-runtime.js';
import type { ModuleVarDecl } from '../ir/index.js';
import { nameTable } from '../name-table.js';
import { evalExpr } from './interp.js';
import { drain } from './interp/drain.js';
import { bindValue } from '../oracle/bind-value.js';
import type { StepCtx } from './interp.js';

export function initialPrivates(
  vars: readonly ModuleVarDecl[],
  ctx: StepCtx,
): Record<string, CpuValue> {
  const privates = nameTable<CpuValue>();
  for (const v of vars) {
    if (v.space !== 'private') continue;
    privates[v.name] = v.init
      ? bindValue(drain(evalExpr(v.init, new Map(), ctx)), v.type)
      : zeroOf(v.type, ctx.structs, ctx.overrides);
  }
  return privates;
}
