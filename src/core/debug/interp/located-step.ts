import { type CpuValue, zeroOf } from '../../cpu-runtime.js';
import { elementOf, fieldOf, isPathStep, type Located } from '../../cpu-runtime/located.js';
import type { Expr } from '../../ir/index.js';
import type { Step, StepCtx } from './types.js';

type Env = Map<string, CpuValue>;
type Evaluate = (e: Expr, env: Env, ctx: StepCtx) => Step<CpuValue>;

export function* locateStep(e: Expr, env: Env, ctx: StepCtx, evaluate: Evaluate): Step<Located> {
  if (!isPathStep(e)) return { value: yield* evaluate(e, env, ctx), inside: true };
  const base = yield* locateStep(e.base, env, ctx, evaluate);
  if (e.op === 'member') return fieldOf(base, e.field);
  return elementStep(base, e, (yield* evaluate(e.idx, env, ctx)) as number, ctx);
}

export function elementStep(
  base: Located,
  e: Extract<Expr, { op: 'index' }>,
  i: number,
  ctx: StepCtx,
): Located {
  return elementOf(base, e, i, (t) => zeroOf(t, ctx.structs, ctx.overrides));
}
