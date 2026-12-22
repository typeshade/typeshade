import type { Expr } from '../../../core/ir/nodes.js';
import { eachExpr } from '../../../core/ir/visit.js';
import { diagnosticAtSpan } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { writesOf, hasWrite, readsAny, type Call, type Fn } from './writes.js';

export function checkLoopCondition(cond: Expr, fn: Fn): void {
  if (!hasWrite(cond, fn)) return;
  if (cond.op === 'compare' && hasWrite(cond.a, fn) !== hasWrite(cond.b, fn)) {
    const [call, other] = hasWrite(cond.a, fn) ? [cond.a, cond.b] : [cond.b, cond.a];
    if (
      call.op === 'call' &&
      !call.args.some((a) => hasWrite(a, fn)) &&
      !readsAny(other, writesOf(call, fn), fn)
    ) {
      return;
    }
  }
  let first: Call | undefined;
  eachExpr(cond, (x) => {
    if (first === undefined && x.op === 'call' && writesOf(x, fn).size > 0) first = x;
  });
  const span = first?.span;
  const text =
    span !== undefined
      ? fn.sourceFile.text.slice(span.start, span.start + span.length)
      : 'a call that writes';
  fn.diagnostics.push(
    diagnosticAtSpan(
      fn.sourceFile,
      span,
      undefined,
      `A while condition runs "${text}" on every iteration, and a call that writes can stand ` +
        `there only as one side of the comparison. Compare the call alone against the bound, ` +
        `or call it into a let at the end of the body and compare that.`,
      TS_CODES.LOOP_BOUND,
    ),
  );
}
