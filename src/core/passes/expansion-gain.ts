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

function loadCounter(m: ModuleDecl): (f: FuncDecl) => number {
  const storage = new Set(m.bindings.filter((b) => b.space === 'storage').map((b) => b.name));
  const byName = new Map(m.funcs.map((g) => [g.name, g]));
  const counted = new Map<string, number>();
  const ofCallee = (name: string): number => {
    const known = counted.get(name);
    const callee = byName.get(name);
    if (known !== undefined || callee === undefined) return known ?? 0;
    counted.set(name, 0);
    const n = inBody(callee);
    counted.set(name, n);
    return n;
  };
  const inExpr = (e: Expr, insidePlace: boolean): number => {
    const isPlace = e.op === 'index' || e.op === 'member';
    let n = isPlace && !insidePlace && storage.has(targetRoot(e) ?? '') ? 1 : 0;
    if (e.op === 'call') n += ofCallee(e.fn);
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
  const inBody = (f: FuncDecl): number => f.body.reduce((n, s) => n + inStmt(s), 0);
  return inBody;
}

export function expansionPays(kept: FuncDecl, expanded: FuncDecl, m: ModuleDecl): boolean {
  if (nodeCount(expanded) > nodeCount(kept) + MAX_EXPANSION_GROWTH) return false;
  const storageLoads = loadCounter(m);
  const loadsKept = storageLoads(kept);
  const loadsExpanded = storageLoads(expanded);
  if (loadsExpanded !== loadsKept) return loadsExpanded < loadsKept;
  return arrayLocals(expanded) === 0 && arrayLocals(kept) > 0;
}
