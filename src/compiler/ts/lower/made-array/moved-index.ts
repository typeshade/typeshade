// Implements: Rule 8.23 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr } from '../../../../core/ir/visit.js';
import { fnReads, fnWrites } from '../../../../core/passes/effects.js';
import { collectMutatedRoots } from '../../../../core/passes/opt/expr-utils.js';
import { isCellArray } from '../../function-values/cells/registry.js';

type Store = Stmt & { s: 'assign'; target: Expr & { op: 'index' } };

export function indexMoves(funcs: readonly FuncDecl[]): (store: Store) => boolean {
  const m = { structs: [], consts: [], bindings: [], funcs };
  const writtenIn = (st: Stmt): Set<string> => {
    const names = new Set<string>();
    collectMutatedRoots([st], names, fnWrites(m));
    return names;
  };
  return (store) => {
    const { idx } = store.target;
    if (writtenIn({ s: 'call', expr: idx }).size > 0) return true;
    const written = writtenIn(store);
    if (idx.op !== 'lit' && [...written].some(isCellArray)) return true;
    const made = store.target.base;
    const writesAnother = [...written].some((name) => !('name' in made) || made.name !== name);
    const isMoved = (name: string): boolean =>
      written.has(name) || (writesAnother && isCellArray(name));
    let moves = false;
    eachExpr(idx, (x) => {
      if (x.op === 'varref' || x.op === 'param' || x.op === 'externref') moves ||= isMoved(x.name);
      if (x.op === 'call') for (const name of fnReads(m).get(x.fn) ?? []) moves ||= isMoved(name);
    });
    return moves;
  };
}
