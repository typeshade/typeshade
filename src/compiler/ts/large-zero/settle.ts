import type { ConstDecl, Expr, FuncDecl, ModuleVarDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr, mapStmtExpr } from '../../../core/ir/visit.js';
import { expandLargeZeros } from './expand.js';
import { assertNoLargeZero } from './guard.js';
import { ZeroHoist } from './hoist.js';
import { holdsRaw } from './names.js';
import { loopCalled } from './loop-calls.js';
import { isLargeZero } from './marker.js';

function holdsLargeZero(e: Expr): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (isLargeZero(x)) found = true;
  });
  return found;
}

function stmtHoldsLargeZero(s: Stmt): boolean {
  let found = false;
  eachStmtExpr(s, (e) => (found ||= holdsLargeZero(e)));
  return found;
}

function settledStmt(s: Stmt, h: ZeroHoist): Stmt {
  const e = (x: Expr): Expr => h.expr(x);
  return mapStmtExpr(s, e, (b) => settledStmt(b, h));
}

function expandedFunc(f: FuncDecl): FuncDecl {
  const memo = new Map<Expr, Expr>();
  const expand = (s: Stmt): Stmt => mapStmtExpr(s, (e) => expandLargeZeros(e, memo), expand);
  return { ...f, body: f.body.map(expand) };
}

function settledFunc(f: FuncDecl, looped: ReadonlySet<string>): FuncDecl {
  if (!f.body.some(stmtHoldsLargeZero)) return f;
  if (looped.has(f.name) || holdsRaw(f)) return expandedFunc(f);
  const h = new ZeroHoist(f);
  const body = f.body.map((s) => settledStmt(s, h));
  return { ...f, body: [...h.top, ...body] };
}

function settledVar(v: ModuleVarDecl): ModuleVarDecl {
  if (v.init === undefined || !holdsLargeZero(v.init)) return v;
  if (isLargeZero(v.init)) {
    const { init: _init, ...rest } = v;
    return rest;
  }
  return { ...v, init: expandLargeZeros(v.init) };
}

function settledConst(c: ConstDecl): ConstDecl {
  if (c.valueExpr === undefined || !holdsLargeZero(c.valueExpr)) return c;
  return { ...c, valueExpr: expandLargeZeros(c.valueExpr) };
}

export function settleLargeZeros(
  funcs: FuncDecl[],
  consts: ConstDecl[],
  vars: readonly ModuleVarDecl[],
): ModuleVarDecl[] {
  const looped = loopCalled(funcs);
  funcs.splice(0, funcs.length, ...funcs.map((f) => settledFunc(f, looped)));
  consts.splice(0, consts.length, ...consts.map(settledConst));
  const settledVars = vars.map(settledVar);
  assertNoLargeZero({ funcs, consts, vars: settledVars });
  return settledVars;
}
