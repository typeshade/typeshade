// Implements: Rule 7.9

import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { HOST_STATE } from '../../../core/passes/effects.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan } from '../diagnostic.js';
import { namesAStore, readsAny, stores, writesOf, type Call, type Fn } from './writes.js';

export function checkLoop(s: Extract<Stmt, { s: 'for' }>, fn: Fn): void {
  if (!refuseHostInUpdate(s, fn)) checkLoopCondition(s.cond, fn);
}

const shownCall = (call: Call | undefined, fn: Fn, otherwise: string): string => {
  const span = call?.span;
  return span === undefined
    ? otherwise
    : fn.sourceFile.text.slice(span.start, span.start + span.length);
};

function firstCall(e: Expr, is: (x: Call) => boolean): Call | undefined {
  let found: Call | undefined;
  eachExpr(e, (x) => {
    if (found === undefined && x.op === 'call' && is(x)) found = x;
  });
  return found;
}

const reachesHost = (fn: Fn, x: Call): boolean => writesOf(x, fn).has(HOST_STATE);

function refuseHostInUpdate(s: Extract<Stmt, { s: 'for' }>, fn: Fn): boolean {
  let call: Call | undefined;
  eachStmtExpr(
    s.update,
    (e) => (call ??= firstCall(e, (x) => reachesHost(fn, x))),
    () => {},
  );
  if (call === undefined) return false;
  fn.diagnostics.push(
    diagnosticAtSpan(
      fn.sourceFile,
      call.span,
      undefined,
      `A loop update runs "${shownCall(call, fn, `${call.fn}()`)}", and a call that reaches a ` +
        `function the host supplies is not supported yet there. Call it at the end of the body.`,
      TS_CODES.LOOP_BOUND,
    ),
  );
  return true;
}

function checkLoopCondition(cond: Expr, fn: Fn): void {
  if (!stores(cond, fn)) return;
  if (cond.op === 'compare' && stores(cond.a, fn) !== stores(cond.b, fn)) {
    const [call, other] = stores(cond.a, fn) ? [cond.a, cond.b] : [cond.b, cond.a];
    if (
      call.op === 'call' &&
      !call.args.some((a) => stores(a, fn)) &&
      !readsAny(other, writesOf(call, fn), fn)
    ) {
      return;
    }
  }
  const first = firstCall(cond, (x) => namesAStore(writesOf(x, fn)));
  const span = first?.span;
  const text = shownCall(first, fn, 'a call that writes');
  const what =
    first === undefined || !reachesHost(fn, first)
      ? 'a call that writes'
      : first.host === true
        ? 'a call of a function the host supplies'
        : 'a call that reaches a function the host supplies';
  fn.diagnostics.push(
    diagnosticAtSpan(
      fn.sourceFile,
      span,
      undefined,
      `A while condition runs "${text}" on every iteration, and ${what} can stand ` +
        `there only as one side of the comparison. Compare the call alone against the bound, ` +
        `or call it into a let at the end of the body and compare that.`,
      TS_CODES.LOOP_BOUND,
    ),
  );
}
