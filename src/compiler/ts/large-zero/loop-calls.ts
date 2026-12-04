import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';

function callsIn(e: Expr, into: Set<string>): void {
  eachExpr(e, (x) => {
    if (x.op === 'call') into.add(x.fn);
  });
}

function calledInLoops(body: readonly Stmt[], inLoop: boolean, into: Map<string, boolean>): void {
  for (const s of body) {
    const here = inLoop || s.s === 'for';
    const direct = new Set<string>();
    eachStmtExpr(
      s,
      (e) => callsIn(e, direct),
      () => undefined,
    );
    for (const name of direct) into.set(name, (into.get(name) ?? false) || here);
    if (s.s === 'for') {
      calledInLoops([s.init, s.update], true, into);
      calledInLoops(s.body, true, into);
    } else if (s.s === 'if') {
      s.arms.forEach((a) => calledInLoops(a.body, inLoop, into));
      calledInLoops(s.elseBody ?? [], inLoop, into);
    } else if (s.s === 'switch') {
      s.cases.forEach((c) => calledInLoops(c.body, inLoop, into));
      calledInLoops(s.defaultBody ?? [], inLoop, into);
    }
  }
}

export function loopCalled(funcs: readonly FuncDecl[]): Set<string> {
  const direct = new Map<string, Map<string, boolean>>();
  for (const f of funcs) {
    const calls = new Map<string, boolean>();
    calledInLoops(f.body, false, calls);
    direct.set(f.name, calls);
  }
  const reached = new Set<string>();
  const visit = (name: string): void => {
    if (reached.has(name)) return;
    reached.add(name);
    for (const callee of direct.get(name)?.keys() ?? []) visit(callee);
  };
  for (const calls of direct.values())
    for (const [callee, inLoop] of calls) if (inLoop) visit(callee);
  return reached;
}
