// Implements: Rule 8.23 (docs/language-design.md; traced in reqs/).

import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren, mapStmtExpr } from '../../../core/ir/visit.js';

export function pushedParams(body: readonly Stmt[]): Set<string> {
  const out = new Set<string>();
  const visit = (e: Expr): void =>
    eachExpr(e, (x) => {
      if (x.op === 'call' && x.fn === 'push' && x.args[0]?.op === 'param') out.add(x.args[0].name);
    });
  const walk = (s: Stmt): void => eachStmtExpr(s, visit, walk);
  body.forEach(walk);
  return out;
}

export function countPushedLengths(body: readonly Stmt[], pushed: ReadonlySet<string>): Stmt[] {
  if (pushed.size === 0) return [...body];
  const rewrite = (e: Expr): Expr => {
    const x = mapChildren(e, rewrite);
    return x.op === 'call' &&
      x.fn === 'arrayLength' &&
      x.args[0]?.op === 'param' &&
      pushed.has(x.args[0].name)
      ? { ...x, fn: 'pushCount' }
      : x;
  };
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, rewrite, stmt);
  return body.map(stmt);
}
