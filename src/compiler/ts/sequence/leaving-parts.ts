import type { Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { withBodies } from '../../../core/passes/hoist-in-place/step-in-body.js';

type Body = readonly Stmt[];

export function readsName(s: Stmt, name: string): boolean {
  let found = false;
  eachStmtExpr(s, (e) =>
    eachExpr(e, (x) => {
      if (x.op === 'varref' && x.name === name) found = true;
    }),
  );
  return found;
}

function mayStartATurn(s: Stmt): boolean {
  if (s.s === 'continue') return true;
  if (s.s === 'for') return false;
  let found = false;
  eachStmtExpr(
    s,
    () => {},
    (inner) => {
      found ||= mayStartATurn(inner);
    },
  );
  return found;
}

export function partsBeforeATurn(
  loop: Extract<Stmt, { s: 'for' }>,
  mustStay: (leaving: Body) => boolean,
): Body {
  const prune = (body: Body, isOwnBreak: boolean): Body => {
    const last = body.at(-1)?.s;
    const leaves = last === 'return' || last === 'discard' || (last === 'break' && isOwnBreak);
    if (leaves && !body.some(mayStartATurn) && !mustStay(body)) return [];
    return body.map((s) => withBodies(s, (inner) => prune(inner, isOwnBreak && s.s === 'if')));
  };
  return prune(loop.body, true);
}
