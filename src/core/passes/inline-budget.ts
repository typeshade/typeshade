import { stageOf } from '../ir/index.js';
import type { Expr, FuncDecl, ModuleDecl } from '../ir/index.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { deadFnElim, mapStmt, memberFold } from './opt/index.js';
import { inlineLinearAll } from './inline-linear.js';
import type { InlineDecision, InlineOpaque } from './force-inline.js';

function callCounts(m: ModuleDecl): ReadonlyMap<string, number> {
  const calls = new Map<string, number>();
  const probe = (e: Expr): Expr => {
    if (e.op === 'call') calls.set(e.fn, (calls.get(e.fn) ?? 0) + 1);
    return e;
  };
  for (const f of m.funcs) for (const s of f.body) mapStmt(s, probe);
  return calls;
}

export function countCalls(m: ModuleDecl, name: string): number {
  return callCounts(m).get(name) ?? 0;
}

export function moduleOps(m: ModuleDecl): number {
  let n = 0;
  for (const f of m.funcs)
    for (const s of f.body) eachStmtExpr(s, (root) => eachExpr(root, () => n++));
  return n;
}

export function inlineWithinBudget(
  m: ModuleDecl,
  policy: InlineOpaque,
  maxGrowth: number,
  report: InlineDecision[] | undefined,
): ModuleDecl {
  const base = moduleOps(m);
  const flagged = new Set(m.funcs.filter((f) => f.opaque === true).map((f) => f.name));
  const cleansFlagged = policy !== 'keep' && flagged.size > 0;
  const decisions = new Map<string, InlineDecision>();
  const counter = { n: 0 };
  let cur = m;

  const admitted = (f: FuncDecl, calls: number): boolean =>
    stageOf(f) === undefined &&
    (!flagged.has(f.name) || policy === 'all' || (policy === 'single-call' && calls === 1));

  const without = (name: string): ModuleDecl | undefined => {
    const opened = {
      ...cur,
      funcs: cur.funcs.map((f) => (f.name === name ? { ...f, opaque: false } : f)),
    };
    const inlined = inlineLinearAll(opened, counter, (x) => x === name);
    if (inlined === opened) return undefined;
    return cleansFlagged ? deadFnElim(memberFold(inlined)) : inlined;
  };

  let ops = base;
  const decide = (
    fn: string,
    callSites: number,
    inlined: boolean,
    reason: InlineDecision['reason'],
  ): void => {
    decisions.delete(fn);
    decisions.set(fn, {
      fn,
      callSites,
      ops,
      growth: ops / base,
      inlined,
      reason,
    });
  };

  const step = (): boolean => {
    const counts = callCounts(cur);
    const candidates = cur.funcs
      .map((f) => ({ f, calls: counts.get(f.name) ?? 0 }))
      .filter(({ f, calls }) => admitted(f, calls))
      .sort((a, b) => a.calls - b.calls || (a.f.name < b.f.name ? -1 : 1));
    for (const { f, calls } of candidates) {
      const next = without(f.name);
      if (next === undefined) decide(f.name, calls, false, 'not-inlinable');
      else if (calls > 1 && !(moduleOps(next) / base <= maxGrowth))
        decide(f.name, calls, false, 'over-budget');
      else {
        cur = next;
        ops = moduleOps(cur);
        decide(f.name, calls, true, 'inlined');
        return true;
      }
    }
    return false;
  };

  while (step());
  report?.push(...decisions.values());
  return cur;
}
