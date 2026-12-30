// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { shownName } from '../../../../core/ir/marked-names.js';
import { eachExpr, eachStmtExpr, mapChildren, mapStmtExpr } from '../../../../core/ir/visit.js';
import { renameTemps } from '../../sequence/moved.js';

const UNNAMED = '#cell';

export const cellIndexName = (irName: string): string => `${irName}${UNNAMED}`;

export const cellOwnerName = (name: string): string =>
  name.endsWith(UNNAMED) ? name.slice(0, -UNNAMED.length) : name;

export function freeName(base: string, taken: Set<string>): string {
  let free = base;
  for (let n = 1; taken.has(free); n++) free = `${base.replace(/_+$/, '')}_${String(n)}`;
  taken.add(free);
  return free;
}

export function namesIn(f: FuncDecl): Set<string> {
  const names = new Set(f.params.map((p) => p.name));
  const read = (e: Expr): void =>
    eachExpr(e, (x) => {
      if ('name' in x && typeof x.name === 'string') names.add(x.name);
      if (x.op === 'call') names.add(x.fn);
    });
  const walk = (s: Stmt): void => {
    if (s.s === 'let' || s.s === 'var') names.add(s.name);
    eachStmtExpr(s, read, walk);
  };
  f.body.forEach(walk);
  return names;
}

export function nameCellIndexes(f: FuncDecl): FuncDecl {
  const names = namesIn(f);
  const given = new Map<string, string>();
  for (const name of [...names].filter((n) => n.endsWith(UNNAMED))) {
    const base = `${shownName(cellOwnerName(name)).replace(/_+$/, '')}_cell`;
    given.set(name, freeName(base, names));
  }
  if (given.size === 0) return f;
  const named = <T extends { readonly name: string }>(at: T): T =>
    given.has(at.name) ? { ...at, name: given.get(at.name)! } : at;
  const celled = (temp: string): string | undefined => given.get(cellIndexName(temp));
  const expr = (e: Expr): Expr => {
    const inner = mapChildren(e, expr);
    renameTemps(inner, celled);
    return inner.op === 'varref' ? named(inner) : inner;
  };
  const stmt = (s: Stmt): Stmt => {
    const inner = mapStmtExpr(s, expr, stmt);
    renameTemps(inner, celled);
    return inner.s === 'let' || inner.s === 'var' ? named(inner) : inner;
  };
  return { ...f, params: f.params.map(named), body: f.body.map(stmt) };
}
