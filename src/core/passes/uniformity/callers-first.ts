import type { FuncDecl, Stmt } from '../../ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import type { Call } from './summary.js';

export function callersFirst(
  funcs: readonly FuncDecl[],
  calls: ReadonlyMap<string, readonly Call[]>,
): readonly FuncDecl[] | undefined {
  const byName = new Map(funcs.map((f) => [f.name, f]));
  if (byName.size !== funcs.length) return undefined;
  const open = new Set<string>();
  const done = new Set<string>();
  const calleesFirst: FuncDecl[] = [];
  const isAcyclicFrom = (f: FuncDecl): boolean => {
    if (done.has(f.name)) return true;
    if (open.has(f.name)) return false;
    open.add(f.name);
    if (!(calls.get(f.name) ?? []).every((call) => isAcyclicFrom(byName.get(call.fn)!)))
      return false;
    done.add(f.name);
    calleesFirst.push(f);
    return true;
  };
  return funcs.every(isAcyclicFrom) ? calleesFirst.reverse() : undefined;
}

export function choosesByTag(funcs: readonly FuncDecl[]): boolean {
  let found = false;
  const visit = (s: Stmt): void =>
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          found ||= x.op === 'matchExpr';
        }),
      visit,
    );
  for (const f of funcs) f.body.forEach(visit);
  return found;
}
