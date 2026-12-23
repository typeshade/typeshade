import type { Stmt } from '../../../core/ir/nodes.js';
import { cloneIr } from '../context.js';
import { countingLoop, withStep } from '../lower/control/step-in-body.js';
import { checkLoopCondition } from './loop-condition.js';
import { fresh } from './names.js';
import { acts, pendingIn, pendingInAll } from './pending.js';
import { runMoved, withValues } from './run-moved.js';
import { hasWrite, readsAny, writesIn, type Fn } from './writes.js';

type For = Extract<Stmt, { s: 'for' }>;

function stepOf(update: Stmt, fn: Fn): Stmt[] {
  if (!acts(update, fn)) return [update];
  const out: Stmt[] = [];
  fn.runStatement(cloneIr(update), out);
  return out;
}

function inOneStatement(step: readonly Stmt[], fn: Fn): Stmt | undefined {
  const [held, last] = step;
  if (step.length === 1) return held;
  if (step.length !== 2 || held?.s !== 'let') return undefined;
  if (last?.s !== 'assign' && last?.s !== 'assignOp') return undefined;
  if (!hasWrite(held.expr, fn) || hasWrite(last.expr, fn)) return undefined;
  if (readsAny(last.expr, writesIn(held.expr, fn), fn)) return undefined;
  return { ...last, expr: withValues(last.expr, new Map([[held.name, held.expr]])) };
}

export function seqLoop(
  s: For,
  seqBody: (body: readonly Stmt[]) => readonly Stmt[],
  out: Stmt[],
  fn: Fn,
): void {
  runMoved([...pendingIn(s.cond, fn), ...pendingInAll([s.update, ...s.body], fn)], out, fn);
  const pre: Stmt[] = [];
  fn.runStatement(s.init, pre);
  const init = pre.pop()!;
  out.push(...pre);
  checkLoopCondition(s.cond, fn);
  const body = seqBody(s.body);
  const step = stepOf(s.update, fn);
  const update = inOneStatement(step, fn);
  if (update !== undefined) {
    out.push({ ...s, init, update, body });
    return;
  }
  const again = (): Stmt[] => stepOf(s.update, fn);
  const loop = countingLoop(
    fresh(fn),
    s.cond,
    withStep(body, again, () => step),
  );
  out.push(init, s.span === undefined ? loop : { ...loop, span: s.span });
}
