// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt } from '../../ir/index.js';
import { stageOf } from '../../ir/index.js';
import { mapChildren, mapStmtExpr } from '../../ir/visit.js';
import { collectLocals } from '../opt/expr-utils.js';

export function giveWay(
  f: FuncDecl,
  wanted: ReadonlySet<string>,
  own: (name: string) => string,
): FuncDecl {
  const entry = stageOf(f) !== undefined;
  const declared = new Set(entry ? [] : f.params.map((p) => p.name));
  collectLocals(f.body, declared);
  const renames = new Map([...declared].filter((n) => wanted.has(n)).map((n) => [n, own(n)]));
  if (renames.size === 0) return f;
  const expression = (e: Expr): Expr => {
    const named = e.op === 'varref' || (e.op === 'param' && !entry);
    const to = named ? renames.get(e.name) : undefined;
    return mapChildren(to === undefined ? e : ({ ...e, name: to } as Expr), expression);
  };
  const statement = (s: Stmt): Stmt => {
    const to = s.s === 'let' || s.s === 'var' ? renames.get(s.name) : undefined;
    return mapStmtExpr(to === undefined ? s : ({ ...s, name: to } as Stmt), expression, statement);
  };
  return {
    ...f,
    params: entry ? f.params : f.params.map((p) => ({ ...p, name: renames.get(p.name) ?? p.name })),
    body: f.body.map(statement),
  };
}
