import type { Expr, Stmt } from '../../../core/ir/nodes.js'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { boolT } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { HOST_STATE } from '../../../core/passes/effects.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan } from '../diagnostic.js';
import { ordersAnEffect, stores, writesOf, type Call, type Fn } from './writes.js';

type For = Extract<Stmt, { s: 'for' }>;

export function testedInOrder(s: For, fn: Fn): For {
  if (!stores(s.cond, fn) && !ordersAnEffect(s.cond, fn)) return s;
  const { counted: _, ...open } = s;
  const leave: Stmt = {
    s: 'if',
    arms: [{ cond: s.cond, body: [] }],
    elseBody: [{ s: 'break' }],
    ...(s.span !== undefined ? { span: s.span } : {}),
  };
  return { ...open, cond: { op: 'lit', type: boolT, value: true }, body: [leave, ...s.body] };
}

const shownCall = ({ fn: name, span }: Call, fn: Fn): string =>
  span === undefined ? `${name}()` : fn.sourceFile.text.slice(span.start, span.start + span.length);

function firstHostCall(e: Expr, fn: Fn): Call | undefined {
  let found: Call | undefined;
  eachExpr(e, (x) => {
    if (found === undefined && x.op === 'call' && writesOf(x, fn).has(HOST_STATE)) found = x;
  });
  return found;
}

export function refuseHostInUpdate(s: For, fn: Fn): void {
  let call: Call | undefined;
  eachStmtExpr(
    s.update,
    (e) => (call ??= firstHostCall(e, fn)),
    () => {},
  );
  if (call === undefined) return;
  fn.diagnostics.push(
    diagnosticAtSpan(
      fn.sourceFile,
      call.span,
      undefined,
      `A loop update runs "${shownCall(call, fn)}", and a call that reaches a ` +
        `host function with no "@pure" is not supported yet there. Call it at the end of the body.`,
      TS_CODES.LOOP_BOUND,
    ),
  );
}
