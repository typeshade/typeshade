// Implements: Rule 7.5 (docs/language-design.md; traced in reqs/).
import { logicalTypeKey as typeKey } from '../optional.js';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { collectMutatedRoots } from '../../../core/passes/opt/expr-utils.js';
import type { LoweringScope } from '../context.js';
import { settledFloat } from '../settle-constants.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { readCond } from './exit-compare.js';
import { foldsExactly, namesOneNumber, roundedAs } from './float-exact.js';
import { F32, F64, floatStall, type FloatFormat } from './float-walk.js';
import { foldConstNumber } from './fold-const.js';
import { readStep, stepOperand, stepText } from './step.js';

const FORMATS: ReadonlyMap<string, FloatFormat> = new Map([
  ['f32', F32],
  ['f64', F64],
]);

export function endlessFloatHeader(
  pre: readonly Stmt[],
  cond: Expr,
  updates: readonly Stmt[],
  scope: LoweringScope,
  writtenInBody: (counter: string) => boolean,
): { message: string; code: TsCode } | undefined {
  for (const init of pre) {
    if (init.s !== 'var' || init.init === undefined) continue;
    const format = FORMATS.get(typeKey(init.type));
    if (format === undefined) continue;
    const others = pre.filter((s) => s !== init);
    const steps = updates.filter((u) => writes([u], init.name));
    if (steps.length !== 1 || writes(others, init.name)) continue;
    const shown = scope.resolveIr(init.name)?.name ?? init.name;
    const sentence = stallSentence(init.name, shown, init.init, cond, steps[0]!, scope, format);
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
  format: FloatFormat,
): string | undefined {
  const exit = readCond(cond, name, scope);
  const step = readStep(update, name, scope);
  if (exit === undefined || step === undefined) return undefined;
  const start = floatConstant(first, scope);
  const bound = floatConstant(exit.bound, scope);
  const by = floatConstant(stepOperand(update, name)!.by, scope);
  if (start === undefined || bound === undefined || by === undefined) return undefined;
  const stall = floatStall(start, exit.cop, bound, step, format);
  if (stall === undefined) return undefined;
  const text = stepText(shown, step);
  const why =
    stall.back === undefined
      ? `leaves "${shown}" at ${stall.at} in ${format.name}.`
      : `moves "${shown}" between ${stall.at} and ${stall.back}.`;
  return `for (${shown} = ${start}; ${shown} ${exit.cop} ${bound}; ${text}) does not exit: "${text}" ${why}`;
}

function floatConstant(expr: Expr, scope: LoweringScope): number | undefined {
  if (expr.op === 'call' && expr.fn === 'f64' && expr.args.length === 1) {
    const inner = floatConstant(expr.args[0]!, scope);
    return inner === undefined ? undefined : roundedAs(expr.args[0]!, inner);
  }
  const settled = settledFloat(expr);
  if (settled !== undefined) return settled;
  const value = foldConstNumber(expr, scope);
  if (value === undefined || !Number.isFinite(Math.fround(value))) return undefined;
  return isWrittenOnce(expr, scope) || foldsExactly(expr, scope) ? value : undefined;
}

function isWrittenOnce(expr: Expr, scope: LoweringScope): boolean {
  if (expr.op === 'unop') return isWrittenOnce(expr.a, scope);
  if (expr.op === 'call' && expr.fn === 'f32') return isWrittenOnce(expr.args[0]!, scope);
  return expr.op === 'lit' || namesOneNumber(expr, scope);
}
