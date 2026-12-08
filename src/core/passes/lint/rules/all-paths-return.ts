import type { Expr, Stmt } from '../../../ir/index.js';
import type { LintRule } from '../engine.js';

/** True iff the last reachable Stmt guarantees an exit. A body with a raw/placeholder
 *  Stmt is treated as may-return (the polygon composer injects returns via a swap). */
/** Whether every path through `body` ends in a `return`. The front end reads it for a
 *  function whose result is optional (Rule 7.10), before any backend runs. */
export function alwaysReturns(body: readonly Stmt[]): boolean {
  return exitsOnEveryPath(body, true);
}
/** Whether every path through `body` ends in a `return` or a `discard`, and one of them ends in
 *  a `discard`: WGSL reads a `discard` as a statement that falls through. */
export const reachesEndOnlyThroughDiscard = (body: readonly Stmt[]): boolean =>
  exitsOnEveryPath(body, true) && !exitsOnEveryPath(body, false);
function exitsOnEveryPath(body: readonly Stmt[], discardExits: boolean): boolean {
  if (body.some((s) => s.s === 'raw' || s.s === 'placeholder')) return true;
  return body.some((s) => stmtTerminates(s, discardExits));
}
const isTrue = (e: Expr): boolean => e.op === 'lit' && e.value === true;
export const endsInEndlessLoop = (body: readonly Stmt[]): boolean =>
  body.some((s) => s.s === 'for' && isTrue(s.cond) && !breaksOut(s.body));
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
function stmtTerminates(s: Stmt, discardExits: boolean): boolean {
  switch (s.s) {
    case 'return':
      return true;
    case 'discard':
      return discardExits;
    case 'if':
      return (
        s.elseBody !== undefined &&
        s.arms.every((arm) => exitsOnEveryPath(arm.body, discardExits)) &&
        exitsOnEveryPath(s.elseBody, discardExits)
      );
    case 'switch':
      return (
        s.defaultBody !== undefined &&
        s.cases.every((c) => exitsOnEveryPath(c.body, discardExits)) &&
        exitsOnEveryPath(s.defaultBody, discardExits)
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
