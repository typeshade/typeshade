import type { Expr, ModuleDecl, Stmt } from '../../core/ir/nodes.js';
import { mapStmtExpr } from '../../core/ir/visit.js';
import { mapExpr } from '../../core/passes/opt/ir-transform.js';
import { checkedOperand } from '../../core/passes/const-bind.js';
import type { Env } from '../../core/passes/const-value.js';
import { constTable } from '../../core/passes/const-expr.js';

type Const = ModuleDecl['consts'][number];

const liftedName = (name: string): string => `_k_${name}`;

function needsRunTime(e: Expr, tainted: ReadonlySet<string>, floating: readonly Env[]): boolean {
  let hit = false;
  mapExpr(e, (x) => {
    if ((x.op === 'constref' && tainted.has(x.name)) || checkedOperand(x, floating) !== undefined) {
      hit = true;
    }
    return x;
  });
  return hit;
}

function readsOf(e: Expr, names: ReadonlySet<string>, into: Set<string>): Expr {
  return mapExpr(e, (x) => {
    if (x.op !== 'constref' || !names.has(x.name)) return x;
    into.add(x.name);
    return { op: 'varref', type: x.type, name: liftedName(x.name) };
  });
}

function rewriteStmt(s: Stmt, f: (e: Expr) => Expr): Stmt {
  return mapStmtExpr(s, f, (b) => rewriteStmt(b, f));
}

export function liftRunTimeConstants(m: ModuleDecl): ModuleDecl {
  const consts = constTable(m);
  const floating: Env[] = [Number, Math.fround].map((round) => ({
    consts,
    memo: new WeakMap(),
    round,
  }));
  const tainted = new Set<string>();
  for (const c of m.consts) {
    if (c.valueExpr !== undefined && needsRunTime(c.valueExpr, tainted, floating)) {
      tainted.add(c.name);
    }
  }
  const lateVars = new Set<string>();
  for (const v of m.vars ?? []) {
    if (v.init !== undefined && needsRunTime(v.init, tainted, floating)) lateVars.add(v.name);
  }
  if (tainted.size === 0 && lateVars.size === 0) return m;
  const lifted = m.consts.filter((c): c is Const & { valueExpr: Expr } => tainted.has(c.name));
  const dependsOn = new Map<string, Set<string>>();
  for (const c of lifted) readsOf(c.valueExpr, tainted, dependsOn.set(c.name, new Set()).get(c.name)!);
  const prologue: Stmt[] = (m.vars ?? [])
    .filter((v) => lateVars.has(v.name))
    .map((v) => ({
      s: 'assign',
      target: { op: 'varref', type: v.type, name: v.name },
      expr: v.init!,
    }));
  return {
    ...m,
    consts: m.consts.filter((c) => !tainted.has(c.name)),
    vars: m.vars?.map((v) => (lateVars.has(v.name) ? { ...v, init: undefined } : v)),
    funcs: m.funcs.map((fn) => {
      const used = new Set<string>();
      const read = (e: Expr): Expr => readsOf(e, tainted, used);
      const own = fn.stage === undefined ? [] : prologue;
      const body = [...own, ...fn.body].map((s) => rewriteStmt(s, read));
      for (const name of used) for (const d of dependsOn.get(name) ?? []) used.add(d);
      const lets: Stmt[] = lifted
        .filter((c) => used.has(c.name))
        .map((c) => ({
          s: 'let',
          name: liftedName(c.name),
          expr: readsOf(c.valueExpr, tainted, new Set()),
        }));
      return { ...fn, body: [...lets, ...body] };
    }),
  };
}
