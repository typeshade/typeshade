import type { Expr } from '../../../core/ir/nodes.js';
import { eachExpr } from '../../../core/ir/visit.js';
import { DERIVATIVE_INTRINSICS, SUBGROUP_INTRINSICS } from '../../../core/intrinsics.js';
import { isWorkgroupUniformCall } from '../../../core/passes/uniformity/workgroup-uniform-call.js';
import type { LoweringScope } from '../context.js';
import { KERNEL_LOOPS } from '../lower/array-methods/loop-limits.js';

const isCollective = (fn: string): boolean =>
  DERIVATIVE_INTRINSICS.has(fn) || SUBGROUP_INTRINSICS.has(fn) || isWorkgroupUniformCall(fn);

export const isFixed = (e: Expr): boolean =>
  e.op === 'lit' || e.op === 'constref' || e.op === 'overrideref';

function runsKernelLoop(e: Expr): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (x.op === 'call' && x.declRef !== undefined && KERNEL_LOOPS.has(x.declRef)) found = true;
  });
  return found;
}

export function mustRunOnce(e: Expr, scope: LoweringScope): boolean {
  if (scope.runsCode(e)) return true;
  let found = false;
  eachExpr(e, (x) => {
    if (x.op === 'call' && isCollective(x.fn)) found = true;
  });
  return found;
}

export const runAhead = (args: readonly Expr[], scope: LoweringScope): boolean =>
  args.some((arg) => mustRunOnce(arg, scope)) && !args.some(runsKernelLoop);
