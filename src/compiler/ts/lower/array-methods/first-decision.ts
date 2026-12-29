// Implements: Rule 8.22 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { mapChildren, mapStmtExpr } from '../../../../core/ir/visit.js';
import { writeFacts } from '../../../../core/passes/effects.js';
import { mustRunOnce } from '../../../../core/passes/runs-once.js';
import { KernelAccess } from '../kernel-access.js';
import { STOPS_EARLY } from './loop-limits.js';

type For = Extract<Stmt, { s: 'for' }>;

function fromTheEnd({ body, cond, init }: For): readonly Stmt[] {
  if (cond.op !== 'compare' || init.s !== 'var')
    throw new Error('A loop of findLastIndex has no counter below a bound.');
  const { type } = init;
  const minus = (a: Expr, b: Expr): Expr => ({ op: 'binop', type, bop: '-', a, b });
  const last = minus(cond.b, { op: 'lit', type, value: 1 });
  const expr = (e: Expr): Expr =>
    e.op === 'varref' && e.name === init.name ? minus(last, e) : mapChildren(e, expr);
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, expr, stmt);
  return body.map(stmt);
}

function leaving(body: readonly Stmt[], fn: FuncDecl): Stmt[] {
  const [test, ...others] = body;
  if (test?.s !== 'if' || test.arms.length !== 1 || others.length > 0)
    throw new Error(`The loop of "${fn.name}" holds more than the test that decides.`);
  const [arm] = test.arms;
  return [{ ...test, arms: [{ ...arm!, body: [...arm!.body, { s: 'break' }] }] }];
}

const changesSomething = (fn: FuncDecl): boolean =>
  new KernelAccess().writtenBy(fn).size > 0 ||
  writeFacts(fn).calls.some((call) => mustRunOnce(call));

export function untilItDecides(fn: FuncDecl): readonly Stmt[] {
  const method = STOPS_EARLY.get(fn);
  if (method === undefined || !changesSomething(fn)) return fn.body;
  return fn.body.map((s) => {
    if (s.s !== 'for') return s;
    const body = method === 'findLastIndex' ? fromTheEnd(s) : s.body;
    return { ...s, body: leaving(body, fn) };
  });
}
