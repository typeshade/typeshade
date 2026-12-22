import type { Expr, Stmt, ConstDecl, FuncDecl, ModuleDecl, ModuleVarDecl } from '../../ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { type ShaderType, isF64, isVec64, isMat64 } from '../../ir/types.js';

export function containsF64(t: ShaderType): boolean {
  if (isF64(t) || isVec64(t) || isMat64(t)) return true;
  if (t.kind === 'array') return containsF64(t.elem);
  return false;
}

export function exprHasF64(e: Expr): boolean {
  if (containsF64(e.type)) return true;
  switch (e.op) {
    case 'lit':
    case 'constref':
    case 'externref':
    case 'overrideref':
    case 'param':
    case 'varref':
      return false;
    case 'binop':
    case 'compare':
    case 'logical':
      return exprHasF64(e.a) || exprHasF64(e.b);
    case 'unop':
      return exprHasF64(e.a);
    case 'call':
    case 'construct':
      return e.args.some(exprHasF64);
    case 'member':
      return exprHasF64(e.base);
    case 'select':
      return exprHasF64(e.cond) || exprHasF64(e.ifTrue) || exprHasF64(e.ifFalse);
    case 'index':
      return exprHasF64(e.base) || exprHasF64(e.idx);
    case 'matchExpr':
      return (
        exprHasF64(e.scrutinee) || e.cases.some(([, v]) => exprHasF64(v)) || exprHasF64(e.default)
      );
  }
}

function stmtHasF64(s: Stmt): boolean {
  switch (s.s) {
    case 'let':
      return exprHasF64(s.expr);
    case 'var':
      return containsF64(s.type) || (s.init !== undefined && exprHasF64(s.init));
    case 'assign':
    case 'assignOp':
      return exprHasF64(s.target) || exprHasF64(s.expr);
    case 'return':
      return s.expr !== undefined && exprHasF64(s.expr);
    case 'call':
      return exprHasF64(s.expr);
    case 'if':
      return (
        s.arms.some((a) => exprHasF64(a.cond) || a.body.some(stmtHasF64)) ||
        (s.elseBody?.some(stmtHasF64) ?? false)
      );
    case 'for':
      return (
        stmtHasF64(s.init) || exprHasF64(s.cond) || stmtHasF64(s.update) || s.body.some(stmtHasF64)
      );
    case 'switch':
      return (
        exprHasF64(s.scrut) ||
        s.cases.some((c) => c.body.some(stmtHasF64)) ||
        (s.defaultBody?.some(stmtHasF64) ?? false)
      );
    default:
      return false;
  }
}

export function constUsesF64(c: ConstDecl): boolean {
  return containsF64(c.type) || (c.valueExpr !== undefined && exprHasF64(c.valueExpr));
}

export function varUsesF64(v: ModuleVarDecl): boolean {
  return containsF64(v.type) || (v.init !== undefined && exprHasF64(v.init));
}

export function moduleUsesF64(m: ModuleDecl): boolean {
  return (
    m.consts.some(constUsesF64) ||
    (m.vars ?? []).some(varUsesF64) ||
    m.structs.some((s) => s.fields.some((f) => containsF64(f.type))) ||
    m.bindings.some((b) => containsF64(b.type)) ||
    m.funcs.some(
      (f) =>
        containsF64(f.ret) || f.params.some((p) => containsF64(p.type)) || f.body.some(stmtHasF64),
    )
  );
}

export function helperCallees(d: FuncDecl): string[] {
  const out = new Set<string>();
  for (const s of d.body)
    eachStmtExpr(s, (e) =>
      eachExpr(e, (x) => {
        if (x.op === 'call' && x.fn.startsWith('df64_')) out.add(x.fn);
      }),
    );
  return [...out];
}

export function helperClosure(
  used: ReadonlySet<string>,
  fns: ReadonlyMap<string, FuncDecl>,
  order: readonly FuncDecl[],
): FuncDecl[] {
  const need = new Set(used);
  const queue = [...used];
  while (queue.length) {
    const d = fns.get(queue.pop()!);
    if (!d) continue;
    for (const callee of helperCallees(d)) {
      if (!need.has(callee)) {
        need.add(callee);
        queue.push(callee);
      }
    }
  }
  return order.filter((d) => need.has(d.name));
}
