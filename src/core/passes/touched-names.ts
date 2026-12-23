import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { atomicWriteRoot, fnReads, fnWrites, writesOutside } from './effects.js';
import { namesCallsWrite } from './name-writes.js';
import { collectLocals } from './opt/expr-utils/statements.js';

export interface TouchedNames {
  readAt(x: Expr): string[];
  writtenByCalls(body: readonly Stmt[]): Set<string>;
}

export function touchedNames(m: ModuleDecl, f: FuncDecl): TouchedNames {
  const own = new Set(f.params.map((p) => p.name));
  collectLocals(f.body, own);
  const ofModule = (names: Iterable<string>): string[] => [...names].filter((n) => !own.has(n));
  return {
    readAt(x) {
      if (x.op === 'varref' || x.op === 'param' || x.op === 'externref') return [x.name];
      return x.op === 'call' ? ofModule(fnReads(m).get(x.fn) ?? []) : [];
    },
    writtenByCalls(body) {
      const names = namesCallsWrite(body);
      const called = (x: Expr): void => {
        if (x.op !== 'call') return;
        for (const n of ofModule(writesOutside(x.fn, fnWrites(m)))) names.add(n);
        const root = atomicWriteRoot(x);
        if (root !== undefined) names.add(root);
      };
      const walk = (st: Stmt): void => eachStmtExpr(st, (e) => eachExpr(e, called), walk);
      body.forEach(walk);
      return names;
    },
  };
}
