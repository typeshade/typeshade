import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { cloneIr } from '../context.js';
import { countingLoop, withStep } from '../../../core/passes/hoist-in-place/step-in-body.js';
import { choosesLateCall } from './late-step.js';
import { refuseHostInUpdate, testedInOrder } from './loop-condition.js';
import { bind, fresh } from './names.js';
import { walkedList } from './arguments.js';
import { mapStmtExpr } from '../../../core/ir/visit.js';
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

function overAnOldList(loop: For, out: Stmt[], fn: Fn): For {
  const list = walkedList(loop, loop.body, fn);
  if (list === undefined) return loop;
  const kept = bind(list, out, fn);
  const [first, ...rest] = loop.body;
  const element = (e: Expr): Expr => (e.op === 'index' ? { ...e, base: kept } : e);
  return { ...loop, body: [mapStmtExpr(first!, element), ...rest] };
}

export function seqLoop(
  written: For,
  seqBody: (body: readonly Stmt[]) => readonly Stmt[],
  out: Stmt[],
  fn: Fn,
): void {
  const s = overAnOldList(written, out, fn);
  runMoved([...pendingIn(s.cond, fn), ...pendingInAll([s.update, ...s.body], fn)], out, fn);
  const pre: Stmt[] = [];
  fn.runStatement(s.init, pre);
  const init = pre.pop()!;
  out.push(...pre);
  refuseHostInUpdate(s, fn);
  const loop = testedInOrder(s, fn);
  const body = seqBody(loop.body);
  const step = stepOf(s.update, fn);
  if (step.length === 1 && !choosesLateCall(s.update, fn.writes)) {
    out.push({ ...loop, init, update: step[0]!, body });
    return;
  }
  const again = (): Stmt[] => stepOf(s.update, fn);
  const stepped = withStep(body, again, () => step);
  const counting = countingLoop(fresh(fn), loop.cond, stepped);
  out.push(init, s.span === undefined ? counting : { ...counting, span: s.span });
}
