// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr } from '../../../../core/ir/visit.js';
import { calledFunction } from './called.js';

type Counts = Map<string, number>;

interface Call {
  readonly fn: string;
  readonly times: number | undefined;
}

const product = (a: number | undefined, b: number | undefined): number | undefined =>
  a === undefined || b === undefined ? undefined : a * b;

function callsOf(s: Stmt, times: number | undefined, out: Call[]): void {
  const takeAt = (e: Expr, runs: number | undefined): void =>
    eachExpr(e, (x) => {
      const fn = calledFunction(x);
      if (fn !== undefined) out.push({ fn, times: runs });
    });
  const take = (e: Expr): void => takeAt(e, times);
  const nestedAt = (body: readonly Stmt[] | undefined, runs: number | undefined): void => {
    for (const b of body ?? []) callsOf(b, runs, out);
  };
  const nested = (body: readonly Stmt[] | undefined): void => nestedAt(body, times);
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
        nested(arm.body);
      }
      nested(s.elseBody);
      break;
    case 'for': {
      const trips = s.counted?.trips;
      const body = product(times, trips);
      callsOf(s.init, times, out);
      takeAt(s.cond, product(times, trips === undefined ? undefined : trips + 1));
      callsOf(s.update, body, out);
      nestedAt(s.body, body);
      break;
    }
    case 'switch':
      take(s.scrut);
      for (const c of s.cases) nested(c.body);
      nested(s.defaultBody);
      break;
    default:
      break;
  }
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
      const out: Call[] = [];
      for (const s of f.body) callsOf(s, 1, out);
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
    const add = (kind: string, count: number): void => {
      mine.set(kind, (mine.get(kind) ?? 0) + count);
    };
    for (const { fn, times } of calls.get(name) ?? []) {
      if (times === 0) continue;
      if (makers.has(fn)) {
        if (times === undefined) bounded = false;
        else add(fn, times);
        continue;
      }
      if (!byName.has(fn) || !reaches.has(fn)) continue;
      const theirs = total(fn);
      if (theirs === null || (times === undefined && theirs.size > 0)) {
        bounded = false;
        continue;
      }
      for (const [k, v] of theirs) add(k, v * times!);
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
