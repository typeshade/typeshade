import type { Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { withBodies } from '../../../core/passes/hoist-in-place/step-in-body.js';

type Body = readonly Stmt[];
type For = Extract<Stmt, { s: 'for' }>;

export function readsAName(s: Stmt, names: ReadonlySet<string>): boolean {
  let found = false;
  eachStmtExpr(s, (e) =>
    eachExpr(e, (x) => {
      if (x.op === 'varref' && names.has(x.name)) found = true;
    }),
  );
  return found;
}

export function namesOfCounter({ init, body }: For): ReadonlySet<string> {
  const names = new Set(init.s === 'var' ? [init.name] : []);
  const visit = (s: Stmt): void => {
    if (s.s === 'let' && s.expr.op === 'varref' && names.has(s.expr.name)) names.add(s.name);
    eachStmtExpr(s, () => {}, visit);
  };
  body.forEach(visit);
  return names;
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

export function partsBeforeATurn(loop: For, mustStay: (leaving: Body) => boolean): Body {
  const prune = (body: Body, isOwnBreak: boolean): Body => {
    const last = body.at(-1)?.s;
    const leaves = last === 'return' || last === 'discard' || (last === 'break' && isOwnBreak);
    const end = leaves ? body.map(mayStartATurn).lastIndexOf(true) + 1 : body.length;
    const kept = mustStay(body.slice(end)) ? body : body.slice(0, end);
    return kept.map((s) => withBodies(s, (inner) => prune(inner, isOwnBreak && s.s === 'if')));
  };
  return prune(loop.body, true);
}
