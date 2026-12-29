import type { FuncDecl, Stmt } from '../ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { isMemoryName } from './caller-memory.js';

export const isHandleVariable = ({ type, mode }: FuncDecl['params'][number]): boolean =>
  mode === 'inout' && isMemoryName(type);

export function handleVariablesOf(f: FuncDecl): ReadonlySet<string> {
  const found = new Set(f.params.filter(isHandleVariable).map((p) => p.name));
  const visit = (s: Stmt): void => {
    if (s.s === 'assign' && isMemoryName(s.target.type) && 'name' in s.target)
      found.add(s.target.name);
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op !== 'call') return;
          x.declRef?.params.forEach((p, i) => {
            const given = x.args[i];
            if (isHandleVariable(p) && given !== undefined && 'name' in given)
              found.add(given.name);
          });
        }),
      visit,
    );
  };
  f.body.forEach(visit);
  return found;
}
