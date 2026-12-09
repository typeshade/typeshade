import type { Expr, Stmt } from '../../../ir/index.js';
import type { LintRule } from '../engine.js';

/** True iff the last reachable Stmt guarantees an exit. A body with a raw/placeholder
 *  Stmt is treated as may-return (the polygon composer injects returns via a swap). */
/** Whether every path through `body` ends in a `return`. The front end reads it for a
 *  function whose result is optional (Rule 7.10), before any backend runs. */
export function alwaysReturns(body: readonly Stmt[]): boolean {
  return exitsOnEveryPath(body, true);
}
export const endsWithoutReturn = (body: readonly Stmt[]): boolean =>
  exitsOnEveryPath(body, true) && !exitsOnEveryPath(body, false);
function exitsOnEveryPath(body: readonly Stmt[], lax: boolean): boolean {
  if (body.some((s) => s.s === 'raw' || s.s === 'placeholder')) return true;
  return body.some((s) => stmtTerminates(s, lax));
}
const isTrue = (e: Expr): boolean => e.op === 'lit' && e.value === true;
function breaksOut(body: readonly Stmt[]): boolean {
  return body.some((s) =>
    s.s === 'break'
      ? true
      : s.s === 'if'
        ? s.arms.some((arm) => breaksOut(arm.body)) ||
          (s.elseBody !== undefined && breaksOut(s.elseBody))
        : false,
  );
}
function stmtTerminates(s: Stmt, lax: boolean): boolean {
  switch (s.s) {
    case 'return':
      return true;
    case 'discard':
      return lax;
    case 'for':
      return lax && isTrue(s.cond) && !breaksOut(s.body);
    case 'if':
      return (
        s.elseBody !== undefined &&
        s.arms.every((arm) => exitsOnEveryPath(arm.body, lax)) &&
        exitsOnEveryPath(s.elseBody, lax)
      );
    case 'switch':
      return (
        s.defaultBody !== undefined &&
        s.cases.every((c) => exitsOnEveryPath(c.body, lax)) &&
        exitsOnEveryPath(s.defaultBody, lax)
      );
    default:
      return false;
  }
}

/** A non-void function must return on every path. */
export const allPathsReturn: LintRule = {
  id: 'all-paths-return',
  description: 'a non-void fn must return on every path',
  severity: 'error',
  category: 'correctness',
  create: (ctx) => ({
    Func(f) {
      if (f.ret.kind !== 'void' && !alwaysReturns(f.body)) {
        ctx.report(`fn '${f.name}' returns non-void but a code path falls through without return`, {
          fn: f.name,
        });
      }
    },
  }),
};
