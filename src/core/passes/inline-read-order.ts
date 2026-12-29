import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/index.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../ir/visit.js';
import {
  bodyHasEffectfulCall,
  callHasEffect,
  exprHasEffect,
  fnWrites,
  type FnWrites,
} from './effects.js';

type Call = Expr & { op: 'call' };

function childrenThatAlwaysRun(e: Expr): readonly Expr[] {
  if (e.op === 'logical') return [e.a];
  if (e.op === 'select') return [e.cond];
  if (e.op === 'matchExpr') return [e.scrutinee];
  const children: Expr[] = [];
  mapChildren(e, (child) => {
    children.push(child);
    return child;
  });
  return children;
}

const alwaysRuns = (e: Expr, wanted: Expr): boolean =>
  e === wanted || childrenThatAlwaysRun(e).some((child) => alwaysRuns(child, wanted));

const callsIn = (exprs: readonly Expr[]): Call[] => {
  const calls: Call[] = [];
  for (const e of exprs) eachExpr(e, (x) => void (x.op === 'call' && calls.push(x)));
  return calls;
};

interface StatementExprs {
  readonly all: readonly Expr[];
  readonly alwaysRun: readonly Expr[];
}

function expressionsOfEachStatement(m: ModuleDecl): StatementExprs[] {
  const out: StatementExprs[] = [];
  const visit = (s: Stmt): void => {
    const own: Expr[] = [];
    eachStmtExpr(s, (e) => own.push(e), visit);
    out.push({ all: own, alwaysRun: s.s === 'if' ? own.slice(0, 1) : own });
  };
  for (const f of m.funcs) f.body.forEach(visit);
  return out;
}

function readsParam(body: readonly Stmt[], name: string): boolean {
  let found = false;
  for (const s of body)
    eachStmtExpr(s, (e) =>
      eachExpr(e, (x) => {
        found ||= (x.op === 'param' || x.op === 'varref') && x.name === name;
      }),
    );
  return found;
}

function returnReadsOnce(f: FuncDecl, acting: FuncDecl['params'], writes: FnWrites): boolean {
  const last = f.body[0];
  if (last?.s !== 'return' || last.expr === undefined) return false;
  const ret = last.expr;
  if (acting.length !== 1 || exprHasEffect(ret, writes)) return false;
  const reads: Expr[] = [];
  eachExpr(ret, (x) => {
    if ((x.op === 'param' || x.op === 'varref') && x.name === acting[0]!.name) reads.push(x);
  });
  return reads.length === 1 && alwaysRuns(ret, reads[0]!);
}

function inliningKeepsReadOrder(m: ModuleDecl, f: FuncDecl, writes: FnWrites): boolean {
  const lifts = f.body.length > 1;
  const acts = lifts && bodyHasEffectfulCall(f.body, writes);
  return expressionsOfEachStatement(m).every(({ all, alwaysRun }) => {
    const calls = callsIn(all);
    return calls
      .filter((x) => x.fn === f.name)
      .every((call) => {
        const acting = f.params.filter((_, i) => {
          const arg = call.args[i];
          return arg !== undefined && exprHasEffect(arg, writes);
        });
        if (!acts && acting.length === 0) return true;
        if (!lifts) return returnReadsOnce(f, acting, writes);
        if (!acting.every((p) => readsParam(f.body, p.name))) return false;
        const inside = callsIn([call]).filter((x) => callHasEffect(x, writes)).length;
        const total = calls.filter((x) => callHasEffect(x, writes)).length;
        return inside === total && alwaysRun.some((e) => alwaysRuns(e, call));
      });
  });
}

export function readOrderKeeper(m: ModuleDecl): (now: ModuleDecl, f: FuncDecl) => boolean {
  const writes = fnWrites(m);
  return (now, f) => inliningKeepsReadOrder(now, f, writes);
}
