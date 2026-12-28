import type { Expr, FuncDecl, Stmt } from '../../ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { targetRoot } from '../opt/expr-utils/roots.js';
import { isUserCall } from './user-call.js';

export function collectWrittenParams(
  body: readonly Stmt[],
  params: ReadonlySet<string>,
  funcs: ReadonlyMap<string, FuncDecl>,
  into: Set<string>,
): void {
  const passed = (e: Expr): void =>
    eachExpr(e, (x) => {
      const callee = x.op === 'call' ? isUserCall(funcs, x) : undefined;
      if (x.op !== 'call' || callee === undefined) return;
      callee.params.forEach((p, i) => {
        const root = p.mode === 'inout' ? targetRoot(x.args[i]!) : undefined;
        if (root !== undefined && params.has(root)) into.add(root);
      });
    });
  for (const s of body) eachStmtExpr(s, passed);
  const walk = (b: readonly Stmt[]): void => {
    for (const s of b) {
      if (s.s === 'assign' || s.s === 'assignOp') {
        let t: Expr = s.target;
        while (t.op === 'member' || t.op === 'index') t = t.base;
        if ((t.op === 'param' || t.op === 'varref') && params.has(t.name)) into.add(t.name);
      } else if (s.s === 'if') {
        s.arms.forEach((a) => walk(a.body));
        if (s.elseBody) walk(s.elseBody);
      } else if (s.s === 'switch') {
        s.cases.forEach((c) => walk(c.body));
        if (s.defaultBody) walk(s.defaultBody);
      } else if (s.s === 'for') {
        walk([s.init, s.update, ...s.body]);
      }
    }
  };
  walk(body);
}
