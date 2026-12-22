import type { Expr, FuncDecl, Stmt } from '../ir/nodes.js';
import { mapStmtExpr } from '../ir/visit.js';
import { isRuntimeArray } from './kernel-lower-ir/walk.js';
import { collectLocals } from './opt/expr-utils.js';
import { rewriteExprsInFunc } from './rename-varrefs.js';
import { freshSpelling } from './variable-names.js';

export function renameDeclared(
  f: FuncDecl,
  names: ReadonlySet<string>,
  taken: Set<string>,
): FuncDecl {
  const declared = new Set(f.params.map((p) => p.name));
  collectLocals(f.body, declared);
  const spelled = new Map<string, string>();
  for (const name of declared) {
    if (!names.has(name)) continue;
    const fresh = freshSpelling(
      name,
      (n) => taken.has(n),
      () => false,
    );
    taken.add(fresh);
    spelled.set(name, fresh);
  }
  if (spelled.size === 0) return f;
  const to = (name: string): string => spelled.get(name) ?? name;
  const read = rewriteExprsInFunc(f, (e: Expr) =>
    (e.op === 'param' || e.op === 'varref') && spelled.has(e.name) && !isRuntimeArray(e.type)
      ? { ...e, name: to(e.name) }
      : e,
  );
  const declare = (st: Stmt): Stmt => {
    const s = mapStmtExpr(st, (e) => e, declare);
    if (s.s === 'let' || s.s === 'var') return { ...s, name: to(s.name) };
    if (s.s === 'for' && s.counted !== undefined)
      return { ...s, counted: { ...s.counted, name: to(s.counted.name) } };
    return s;
  };
  return {
    ...read,
    params: read.params.map((p) => ({ ...p, name: to(p.name) })),
    body: read.body.map(declare),
  };
}
