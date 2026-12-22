import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/index.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../ir/visit.js';
import { targetRoot } from './opt/expr-utils/roots.js';
import { analyzeLoop } from './opt/unroll.js';

export const MAX_EXPANSION_GROWTH = 256;
const MAX_COUNTED_TRIPS = 4096;

export function nodeCount(f: FuncDecl): number {
  let n = 0;
  for (const s of f.body) eachStmtExpr(s, (e) => eachExpr(e, () => n++));
  return n;
}

function arrayLocals(f: FuncDecl): number {
  let n = 0;
  const visit = (s: Stmt): void => {
    if (s.s === 'var' && s.type.kind === 'array') n++;
    if (s.s === 'let' && s.expr.type.kind === 'array') n++;
    eachStmtExpr(s, () => {}, visit);
  };
  f.body.forEach(visit);
  return n;
}

function storageLoads(f: FuncDecl, m: ModuleDecl, active: ReadonlySet<string> = new Set()): number {
  const storage = new Set(m.bindings.filter((b) => b.space === 'storage').map((b) => b.name));
  const byName = new Map(m.funcs.map((g) => [g.name, g]));
  const inExpr = (e: Expr, insidePlace: boolean): number => {
    const isPlace = e.op === 'index' || e.op === 'member';
    let n = isPlace && !insidePlace && storage.has(targetRoot(e) ?? '') ? 1 : 0;
    const callee = e.op === 'call' && !active.has(e.fn) ? byName.get(e.fn) : undefined;
    if (callee !== undefined) n += storageLoads(callee, m, new Set([...active, callee.name]));
    const base = isPlace ? e.base : undefined;
    mapChildren(e, (c) => {
      n += inExpr(c, c === base);
      return c;
    });
    return n;
  };
  const inStmt = (s: Stmt): number => {
    let n = 0;
    eachStmtExpr(
      s,
      (e) => (n += inExpr(e, false)),
      (inner) => (n += inStmt(inner)),
    );
    return s.s === 'for' ? n * (analyzeLoop(s, MAX_COUNTED_TRIPS)?.seq.length ?? 1) : n;
  };
  return f.body.reduce((n, s) => n + inStmt(s), 0);
}

export function expansionPays(kept: FuncDecl, expanded: FuncDecl, m: ModuleDecl): boolean {
  if (nodeCount(expanded) > nodeCount(kept) + MAX_EXPANSION_GROWTH) return false;
  const loadsKept = storageLoads(kept, m);
  const loadsExpanded = storageLoads(expanded, m);
  if (loadsExpanded !== loadsKept) return loadsExpanded < loadsKept;
  return arrayLocals(expanded) === 0 && arrayLocals(kept) > 0;
}
