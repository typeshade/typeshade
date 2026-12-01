import { type Node } from '../ir/node.js';
import type { Expr, Stmt, FuncDecl, ModuleDecl } from '../ir/nodes.js';
import { f32T, i32T, u32T, vec4fT } from '../ir/types.js';

export const scrutI32: Expr = { op: 'param', type: i32T, name: 's' };
export const scrutU32: Expr = { op: 'param', type: u32T, name: 's' };
export const scrutF32: Expr = { op: 'param', type: f32T, name: 's' };

export function returnStmt(e: Expr): Stmt {
  return { s: 'return', expr: e };
}

export function moduleFromBody(
  name: string,
  paramType: typeof f32T | typeof i32T | typeof u32T,
  retType: typeof i32T | typeof vec4fT,
  body: Stmt[],
): ModuleDecl {
  const fn: FuncDecl = {
    name,
    params: [{ name: 's', type: paramType }],
    ret: retType,
    body,
  };
  return { consts: [], structs: [], bindings: [], funcs: [fn] };
}

export function countMatchExprs(m: ModuleDecl): number {
  let n = 0;
  const visitExpr = (e: Expr): void => {
    if (e.op === 'matchExpr') n++;
    switch (e.op) {
      case 'binop':
      case 'compare':
      case 'logical':
        visitExpr(e.a);
        visitExpr(e.b);
        break;
      case 'unop':
        visitExpr(e.a);
        break;
      case 'call':
      case 'construct':
        e.args.forEach(visitExpr);
        break;
      case 'member':
        visitExpr(e.base);
        break;
      case 'select':
        visitExpr(e.cond);
        visitExpr(e.ifTrue);
        visitExpr(e.ifFalse);
        break;
      case 'index':
        visitExpr(e.base);
        visitExpr(e.idx);
        break;
      case 'matchExpr':
        visitExpr(e.scrutinee);
        e.cases.forEach(([, v]) => visitExpr(v));
        visitExpr(e.default);
        break;
      case 'lit':
      case 'constref':
      case 'param':
      case 'varref':
        break;
    }
  };
  const visitStmt = (s: Stmt): void => {
    switch (s.s) {
      case 'let':
        visitExpr(s.expr);
        break;
      case 'var':
        if (s.init) visitExpr(s.init);
        break;
      case 'assign':
      case 'assignOp':
        visitExpr(s.target);
        visitExpr(s.expr);
        break;
      case 'return':
        if (s.expr) visitExpr(s.expr);
        break;
      case 'if':
        s.arms.forEach((a) => {
          visitExpr(a.cond);
          a.body.forEach(visitStmt);
        });
        s.elseBody?.forEach(visitStmt);
        break;
      case 'for':
        visitStmt(s.init);
        visitExpr(s.cond);
        visitStmt(s.update);
        s.body.forEach(visitStmt);
        break;
      case 'switch':
        visitExpr(s.scrut);
        s.cases.forEach((c) => c.body.forEach(visitStmt));
        s.defaultBody?.forEach(visitStmt);
        break;
      case 'break':
      case 'continue':
      case 'discard':
        break;
    }
  };
  for (const f of m.funcs) f.body.forEach(visitStmt);
  return n;
}

export function replaceScrutinee(e: Expr, scrut: Expr): Expr {
  if (e.op !== 'matchExpr') return e;
  return { ...e, scrutinee: scrut };
}

export class MockNodeFromExpr<K extends string> {
  constructor(
    private readonly e: Expr,
    private readonly _t: typeof i32T | typeof vec4fT,
  ) {}
  asNode(): Node<K> {
    const _t = this._t;
    return { expr: this.e, type: _t, __k: undefined as K | undefined } as unknown as Node<K>;
  }
}
