// Implements: Rule 7.5 (docs/language-design.md; traced in reqs/).
import { logicalTypeKey as typeKey } from '../optional.js';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr } from '../../../core/ir/visit.js';
import type { LoweringScope } from '../context.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { readCond } from './exit-compare.js';
import { f32StuckAt } from './f32-walk.js';
import { foldConstNumber } from './fold-const.js';
import { readStep, stepText } from './step.js';

export function endlessF32Header(
  init: Stmt,
  cond: Expr,
  update: Stmt,
  scope: LoweringScope,
): { message: string; code: TsCode } | undefined {
  if (init.s !== 'var' || init.init === undefined || typeKey(init.type) !== 'f32') return undefined;
  const exit = readCond(cond, init.name, scope);
  const step = readStep(update, init.name, scope);
  if (exit === undefined || step === undefined) return undefined;
  const start = f32Constant(init.init, scope);
  const bound = f32Constant(exit.bound, scope);
  if (start === undefined || bound === undefined) return undefined;
  const stuck = f32StuckAt(start, exit.cop, bound, step);
  if (stuck === undefined) return undefined;
  const shown = scope.resolveIr(init.name)?.name ?? init.name;
  const text = stepText(shown, step);
  return {
    message:
      `for (${shown} = ${start}; ${shown} ${exit.cop} ${bound}; ${text}) does not exit: ` +
      `at ${stuck}, "${text}" rounds back to ${stuck} in f32.`,
    code: TS_CODES.LOOP_INFINITE,
  };
}

function f32Constant(expr: Expr, scope: LoweringScope): number | undefined {
  const value = foldConstNumber(expr, scope);
  if (value === undefined || !Number.isFinite(Math.fround(value))) return undefined;
  return isWrittenOnce(expr) || foldsExactly(expr, scope) ? value : undefined;
}

function isWrittenOnce(expr: Expr): boolean {
  if (expr.op === 'unop') return isWrittenOnce(expr.a);
  if (expr.op === 'call' && expr.fn === 'f32') return isWrittenOnce(expr.args[0]!);
  return expr.op === 'lit' || expr.op === 'constref';
}

function foldsExactly(expr: Expr, scope: LoweringScope): boolean {
  let exact = true;
  eachExpr(expr, (e) => {
    const value = foldConstNumber(e, scope);
    if (value === undefined || Math.fround(value) !== value) exact = false;
  });
  return exact;
}
