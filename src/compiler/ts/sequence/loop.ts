import type { Stmt } from '../../../core/ir/nodes.js';
import { cloneIr } from '../context.js';
import { countingLoop, withStep } from './step-in-body.js';
import { checkLoopCondition } from './loop-condition.js';
import { fresh } from './names.js';
import { acts, pendingIn, pendingInAll } from './pending.js';
import { runMoved } from './run-moved.js';
import type { Fn } from './writes.js';

type For = Extract<Stmt, { s: 'for' }>;

function stepOf(update: Stmt, fn: Fn): Stmt[] {
  if (!acts(update, fn)) return [update];
  const out: Stmt[] = [];
  fn.runStatement(cloneIr(update), out);
  return out;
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
  if (step.length === 1) {
    out.push({ ...s, init, update: step[0]!, body });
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
