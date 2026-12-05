// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr } from '../../../../core/ir/visit.js';

type Counts = Map<string, number>;

function exprCalls(e: Expr, out: string[]): void {
  eachExpr(e, (x) => {
    if (x.op === 'call') out.push(x.fn);
  });
}

function callsOf(s: Stmt, inLoop: boolean, out: { fn: string; loop: boolean }[]): void {
  const here: string[] = [];
  const take = (e: Expr): void => exprCalls(e, here);
  const flush = (loop: boolean): void => {
    for (const fn of here.splice(0)) out.push({ fn, loop: loop || inLoop });
  };
  const nested = (body: readonly Stmt[] | undefined, loop: boolean): void => {
    for (const b of body ?? []) callsOf(b, loop || inLoop, out);
  };
  switch (s.s) {
    case 'let':
      take(s.expr);
      break;
    case 'var':
      if (s.init !== undefined) take(s.init);
      break;
    case 'assign':
    case 'assignOp':
      take(s.target);
      take(s.expr);
      break;
    case 'call':
    case 'return':
      if (s.expr !== undefined) take(s.expr);
      break;
    case 'if':
      for (const arm of s.arms) {
        take(arm.cond);
        flush(false);
        nested(arm.body, false);
      }
      nested(s.elseBody, false);
      break;
    case 'for':
      callsOf(s.init, inLoop, out);
      take(s.cond);
      flush(true);
      callsOf(s.update, true, out);
      nested(s.body, true);
      break;
    case 'switch':
      take(s.scrut);
      flush(false);
      for (const c of s.cases) nested(c.body, false);
      nested(s.defaultBody, false);
      break;
    default:
      break;
  }
  flush(false);
}

export interface Allocations {
  readonly counts: Counts;
  readonly unbounded: ReadonlySet<string>;
}

export function allocationCounts(
  funcs: readonly FuncDecl[],
  makers: ReadonlySet<string>,
): Allocations {
  const byName = new Map(funcs.map((f) => [f.name, f]));
  const calls = new Map(
    funcs.map((f) => {
      const out: { fn: string; loop: boolean }[] = [];
      for (const s of f.body) callsOf(s, false, out);
      return [f.name, out] as const;
    }),
  );
  const reaches = new Set<string>(
    funcs.filter((f) => (calls.get(f.name) ?? []).some((c) => makers.has(c.fn))).map((f) => f.name),
  );
  for (let grew = true; grew;) {
    grew = false;
    for (const f of funcs) {
      if (reaches.has(f.name)) continue;
      if ((calls.get(f.name) ?? []).some((c) => reaches.has(c.fn))) {
        reaches.add(f.name);
        grew = true;
      }
    }
  }
  const memo = new Map<string, Counts | null>();
  const walking = new Set<string>();
  const total = (name: string): Counts | null => {
    if (memo.has(name)) return memo.get(name)!;
    if (walking.has(name)) return null;
    walking.add(name);
    const mine: Counts = new Map();
    let bounded = true;
    for (const { fn, loop } of calls.get(name) ?? []) {
      if (makers.has(fn)) {
        if (loop) bounded = false;
        mine.set(fn, (mine.get(fn) ?? 0) + 1);
        continue;
      }
      if (!byName.has(fn) || !reaches.has(fn)) continue;
      const theirs = total(fn);
      if (theirs === null || (loop && theirs.size > 0)) {
        bounded = false;
        continue;
      }
      for (const [k, v] of theirs) mine.set(k, (mine.get(k) ?? 0) + v);
    }
    walking.delete(name);
    const result = bounded ? mine : null;
    memo.set(name, result);
    return result;
  };
  const out: Counts = new Map();
  const unbounded = new Set<string>();
  for (const f of funcs) {
    if (makers.has(f.name)) continue;
    const t = total(f.name);
    if (t === null) {
      for (const m of makers) unbounded.add(m);
      continue;
    }
    for (const [k, v] of t) out.set(k, Math.max(out.get(k) ?? 0, v));
  }
  for (const m of unbounded) out.delete(m);
  return { counts: out, unbounded };
}
