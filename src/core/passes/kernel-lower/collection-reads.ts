import type { Expr, FuncDecl, Stmt } from '../../ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { lastLoopOf } from '../kernel-stores.js';
import { passesCollection } from './collection-closures.js';
import { addsPerRun } from './push-counts.js';

export const isLookup = (x: Expr & { op: 'call' }): boolean =>
  x.fn === 'collectionHas' || x.fn === 'collectionGet' || x.fn === 'collectionSize';

export function readsCollection(sts: readonly Stmt[], name: string): boolean {
  let found = false;
  const visit = (e: Expr): void =>
    eachExpr(e, (x) => {
      const target = x.op === 'call' && isLookup(x) ? x.args[0] : undefined;
      if (passesCollection(x, name) || (target?.op === 'param' && target.name === name))
        found = true;
    });
  const walk = (st: Stmt): void => eachStmtExpr(st, visit, walk);
  sts.forEach(walk);
  return found;
}

export function collectionReadGap(f: FuncDecl): string | undefined {
  const held = f.params.flatMap((p) =>
    p.type.kind === 'collection'
      ? [{ name: p.name, what: `the ${p.type.value === undefined ? 'Set' : 'Map'} "${p.name}"` }]
      : [],
  );
  const addedBy = new Map<string, number>();
  let j = 0;
  for (const st of f.body.slice(0, lastLoopOf(f.body) + 1)) {
    const outside: Stmt[] =
      st.s === 'for' ? [st.init, { s: 'call', expr: st.cond }, st.update] : [st];
    const read = held.filter((c) => readsCollection(outside, c.name));
    const stale = read.find((c) => addedBy.has(c.name));
    if (stale !== undefined)
      return st.s === 'for'
        ? `the range of a loop after loop ${addedBy.get(stale.name)!} reads ${stale.what}, which that loop adds to, and the call computes a range before it dispatches`
        : `a statement after loop ${addedBy.get(stale.name)!} reads ${stale.what}, which that loop adds to, and the call uploads a collection for the loops alone`;
    if (st.s !== 'for') {
      if (read.length > 0)
        return `a statement before loop ${j + 1} reads ${read[0]!.what}, and the call uploads a collection for the loops alone`;
      continue;
    }
    j++;
    for (const c of held.filter((h) => addsPerRun(st.body, h.name) !== 0)) {
      if (readsCollection([{ s: 'call', expr: st.cond }], c.name))
        return `the condition of loop ${j} reads ${c.what}, which the loop adds to, and the call computes a range before it dispatches`;
      addedBy.set(c.name, j);
    }
  }
  return undefined;
}
