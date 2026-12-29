import type { Expr, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';

export type Holds = (e: Expr) => boolean;

type Call = Extract<Expr, { op: 'call' }>;

function eachCall(e: Expr, visit: (call: Call) => void): void {
  eachExpr(e, (x) => {
    if (x.op === 'call') visit(x);
  });
}

export function holdsCallThat(
  m: ModuleDecl,
  isOne: (call: Call) => boolean,
  holdsOne: (s: Stmt) => boolean = () => false,
): Holds {
  const callers = new Map<string, Set<string>>();
  const reached = new Set<string>();
  for (const { name, body } of m.funcs) {
    const visit = (s: Stmt): void => {
      if (holdsOne(s)) reached.add(name);
      const note = (call: Call): void => {
        if (isOne(call)) reached.add(name);
        callers.set(call.fn, (callers.get(call.fn) ?? new Set()).add(name));
      };
      eachStmtExpr(s, (e) => eachCall(e, note), visit);
    };
    body.forEach(visit);
  }
  for (const name of reached) for (const caller of callers.get(name) ?? []) reached.add(caller);
  return (e) => {
    let found = false;
    eachCall(e, (call) => {
      if (isOne(call) || reached.has(call.fn)) found = true;
    });
    return found;
  };
}
