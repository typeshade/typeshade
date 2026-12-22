import type ts from 'typescript';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { typeKey } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { celledIn } from '../function-values/cells/registry.js';
import { ownStorage, placeOf } from './written-while-held.js';

export type ReadsShared = (callee: string, isAsked: (type: string) => boolean) => boolean;

interface Reads {
  readonly types: ReadonlySet<string>;
  readonly calls: ReadonlySet<string>;
}

function readsOf(f: FuncDecl, cell: ts.Node | undefined): Reads {
  const own = ownStorage(f);
  const types = new Set<string>();
  const calls = new Set<string>();
  const visit = (e: Expr): void => {
    if (e.op === 'call') calls.add(e.fn);
    const { root, owners } = placeOf(e);
    if (root === undefined || own.has(root)) return;
    const site = celledIn(f.name).get(root)?.site;
    if (site !== undefined && site === cell) return;
    for (const t of [typeKey(e.type), ...owners]) types.add(t);
  };
  const walk = (s: Stmt): void => eachStmtExpr(s, (e) => eachExpr(e, visit), walk);
  f.body.forEach(walk);
  return { types, calls };
}

export function readsShared(
  funcs: ReadonlyMap<string, FuncDecl>,
  cell: ts.Node | undefined,
): ReadsShared {
  const known = new Map<string, Reads>();
  return (callee, isAsked) => {
    const seen = new Set<string>();
    const queue = [callee];
    for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
      const f = funcs.get(name);
      if (f === undefined || seen.has(name)) continue;
      seen.add(name);
      const reads = known.get(name) ?? readsOf(f, cell);
      known.set(name, reads);
      if ([...reads.types].some(isAsked)) return true;
      queue.push(...reads.calls);
    }
    return false;
  };
}
