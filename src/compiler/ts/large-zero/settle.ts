import type { ConstDecl, Expr, FuncDecl, ModuleVarDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { expandLargeZeros } from './expand.js';
import { assertNoLargeZero } from './guard.js';
import { ZeroHoist } from './hoist.js';
import { isLargeZero } from './marker.js';
import { FreshNames, namesOf } from './names.js';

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

function useCounts(s: Stmt): Map<Expr, number> {
  const uses = new Map<Expr, number>();
  eachStmtExpr(
    s,
    (e) =>
      eachExpr(e, (x) => {
        if (isLargeZero(x)) uses.set(x, (uses.get(x) ?? 0) + 1);
      }),
    () => undefined,
  );
  return uses;
}

class Settle {
  constructor(private readonly names: FreshNames) {}

  body(b: readonly Stmt[]): Stmt[] {
    return b.flatMap((s) => this.stmt(s));
  }

  stmt(s: Stmt): Stmt[] {
    const h = new ZeroHoist(this.names, useCounts(s));
    let out: Stmt;
    switch (s.s) {
      case 'let':
        out = { ...s, expr: h.value(s.expr) };
        break;
      case 'var':
        out = s.init === undefined ? s : { ...s, init: h.value(s.init) };
        break;
      case 'assign':
      case 'assignOp':
        out = { ...s, target: h.expr(s.target), expr: h.expr(s.expr) };
        break;
      case 'call':
        out = { ...s, expr: h.expr(s.expr) };
        break;
      case 'return':
        out = s.expr === undefined ? s : { ...s, expr: h.expr(s.expr) };
        break;
      case 'if':
        out = {
          ...s,
          arms: s.arms.map((a) => ({ cond: h.expr(a.cond), body: this.body(a.body) })),
          ...(s.elseBody ? { elseBody: this.body(s.elseBody) } : {}),
        };
        break;
      case 'for': {
        const init = this.stmt(s.init);
        const update = this.stmt(s.update);
        const cond = h.expr(s.cond);
        h.before.push(...init.slice(0, -1), ...update.slice(0, -1));
        out = {
          ...s,
          init: init.at(-1)!,
          cond,
          update: update.at(-1)!,
          body: this.body(s.body),
        };
        break;
      }
      case 'switch':
        out = {
          ...s,
          scrut: h.expr(s.scrut),
          cases: s.cases.map((c) => ({ ...c, body: this.body(c.body) })),
          ...(s.defaultBody ? { defaultBody: this.body(s.defaultBody) } : {}),
        };
        break;
      default:
        out = s;
    }
    return [...h.before, out];
  }
}

function settledFunc(f: FuncDecl): FuncDecl {
  if (!f.body.some(stmtHoldsLargeZero)) return f;
  return { ...f, body: new Settle(new FreshNames(namesOf(f))).body(f.body) };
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
  funcs.splice(0, funcs.length, ...funcs.map(settledFunc));
  consts.splice(0, consts.length, ...consts.map(settledConst));
  const settledVars = vars.map(settledVar);
  assertNoLargeZero({ funcs, consts, vars: settledVars });
  return settledVars;
}
