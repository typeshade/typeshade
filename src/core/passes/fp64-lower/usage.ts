import type { Expr, Stmt, FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../ir/visit.js';
import { type ShaderType, isF64, isVec64, isMat64 } from '../../ir/types.js';

export const holdsF64 = (t: ShaderType): boolean => isF64(t) || isVec64(t) || isMat64(t);

export function containsF64(t: ShaderType): boolean {
  if (holdsF64(t)) return true;
  if (t.kind === 'array') return containsF64(t.elem);
  return false;
}

export function exprHasF64(e: Expr, without = new Set<Expr>()): boolean {
  if (containsF64(e.type)) return true;
  if (without.has(e)) return false;
  without.add(e);
  let found = false;
  mapChildren(e, (c) => {
    found ||= exprHasF64(c, without);
    return c;
  });
  return found;
}

function stmtHasF64(s: Stmt, without: Set<Expr>): boolean {
  let found = s.s === 'var' && containsF64(s.type);
  eachStmtExpr(
    s,
    (e) => {
      found ||= exprHasF64(e, without);
    },
    (inner) => {
      found ||= stmtHasF64(inner, without);
    },
  );
  return found;
}

export function moduleUsesF64(m: ModuleDecl): boolean {
  const without = new Set<Expr>();
  const has = (type: ShaderType, value?: Expr): boolean =>
    containsF64(type) || (value !== undefined && exprHasF64(value, without));
  return (
    m.consts.some((c) => has(c.type, c.valueExpr)) ||
    m.structs.some((s) => s.fields.some((f) => has(f.type))) ||
    m.bindings.some((b) => has(b.type)) ||
    (m.vars ?? []).some((v) => has(v.type, v.init)) ||
    m.funcs.some(
      (f) =>
        containsF64(f.ret) ||
        f.params.some((p) => containsF64(p.type)) ||
        f.body.some((x) => stmtHasF64(x, without)),
    )
  );
}

export function helperCallees(d: FuncDecl): ReadonlyMap<string, FuncDecl | undefined> {
  const out = new Map<string, FuncDecl | undefined>();
  for (const s of d.body)
    eachStmtExpr(s, (e) =>
      eachExpr(e, (x) => {
        if (x.op === 'call' && x.fn.startsWith('df64_')) out.set(x.fn, x.declRef as FuncDecl);
      }),
    );
  return out;
}
