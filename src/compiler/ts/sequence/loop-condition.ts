import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { boolT } from '../../../core/ir/types.js';
import { hasWrite, readsAny, writesOf, type Fn } from './writes.js';

type For = Extract<Stmt, { s: 'for' }>;

function runsAlone(cond: Expr, fn: Fn): boolean {
  if (!hasWrite(cond, fn)) return true;
  if (cond.op !== 'compare' || hasWrite(cond.a, fn) === hasWrite(cond.b, fn)) return false;
  const [call, other] = hasWrite(cond.a, fn) ? [cond.a, cond.b] : [cond.b, cond.a];
  return (
    call.op === 'call' &&
    !call.args.some((a) => hasWrite(a, fn)) &&
    !readsAny(other, writesOf(call, fn), fn)
  );
}

export function testedInOrder(s: For, fn: Fn): For {
  if (runsAlone(s.cond, fn)) return s;
  const { counted: _, ...open } = s;
  const leave: Stmt = {
    s: 'if',
    arms: [{ cond: s.cond, body: [] }],
    elseBody: [{ s: 'break' }],
    ...(s.span !== undefined ? { span: s.span } : {}),
  };
  return { ...open, cond: { op: 'lit', type: boolT, value: true }, body: [leave, ...s.body] };
}
