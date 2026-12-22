// Implements: Rule 7.5 (docs/language-design.md; traced in reqs/).
import { logicalTypeKey as typeKey } from '../optional.js';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr } from '../../../core/ir/visit.js';
import { collectMutatedRoots } from '../../../core/passes/opt/expr-utils.js';
import type { LoweringScope } from '../context.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { readCond } from './exit-compare.js';
import { f32Stall } from './f32-walk.js';
import { foldConstNumber } from './fold-const.js';
import { readStep, stepOperand, stepText } from './step.js';

export function endlessF32Header(
  pre: readonly Stmt[],
  cond: Expr,
  updates: readonly Stmt[],
  scope: LoweringScope,
  writtenInBody: (counter: string) => boolean,
): { message: string; code: TsCode } | undefined {
  for (const init of pre) {
    if (init.s !== 'var' || init.init === undefined || typeKey(init.type) !== 'f32') continue;
    const others = pre.filter((s) => s !== init);
    const steps = updates.filter((u) => writes([u], init.name));
    if (steps.length !== 1 || writes(others, init.name)) continue;
    const shown = scope.resolveIr(init.name)?.name ?? init.name;
    const sentence = stallSentence(init.name, shown, init.init, cond, steps[0]!, scope);
    if (sentence !== undefined && !writtenInBody(shown)) {
      return { message: sentence, code: TS_CODES.LOOP_INFINITE };
    }
  }
  return undefined;
}

function writes(stmts: readonly Stmt[], name: string): boolean {
  const roots = new Set<string>();
  collectMutatedRoots(stmts, roots);
  return roots.has(name);
}

function stallSentence(
  name: string,
  shown: string,
  first: Expr,
  cond: Expr,
  update: Stmt,
  scope: LoweringScope,
): string | undefined {
  const exit = readCond(cond, name, scope);
  const step = readStep(update, name, scope);
  if (exit === undefined || step === undefined) return undefined;
  const start = f32Constant(first, scope);
  const bound = f32Constant(exit.bound, scope);
  const by = f32Constant(stepOperand(update, name)!.by, scope);
  if (start === undefined || bound === undefined || by === undefined) return undefined;
  const stall = f32Stall(start, exit.cop, bound, step);
  if (stall === undefined) return undefined;
  const text = stepText(shown, step);
  const why =
    stall.back === undefined
      ? `leaves "${shown}" at ${stall.at} in f32.`
      : `moves "${shown}" between ${stall.at} and ${stall.back}.`;
  return `for (${shown} = ${start}; ${shown} ${exit.cop} ${bound}; ${text}) does not exit: "${text}" ${why}`;
}

function f32Constant(expr: Expr, scope: LoweringScope): number | undefined {
  const value = foldConstNumber(expr, scope);
  if (value === undefined || !Number.isFinite(Math.fround(value))) return undefined;
  return isWrittenOnce(expr, scope) || foldsExactly(expr, scope) ? value : undefined;
}

function isWrittenOnce(expr: Expr, scope: LoweringScope): boolean {
  if (expr.op === 'unop') return isWrittenOnce(expr.a, scope);
  if (expr.op === 'call' && expr.fn === 'f32') return isWrittenOnce(expr.args[0]!, scope);
  return expr.op === 'lit' || namesOneNumber(expr, scope);
}

function namesOneNumber(expr: Expr, scope: LoweringScope): boolean {
  if (expr.op !== 'varref' && expr.op !== 'constref') return false;
  return scope.resolveIr(expr.name)?.isOneNumber === true;
}

function foldsExactly(expr: Expr, scope: LoweringScope): boolean {
  let exact = true;
  eachExpr(expr, (e) => {
    const value = foldConstNumber(e, scope);
    const named = e.op === 'varref' || e.op === 'param' || e.op === 'constref';
    if (named && !namesOneNumber(e, scope)) exact = false;
    if (value === undefined || Math.fround(value) !== value) exact = false;
  });
  return exact;
}
