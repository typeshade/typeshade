// Implements: Rule 6.3 (docs/language-design.md; traced in reqs/).
// Implements: Rule 6.5 (docs/language-design.md; traced in reqs/).
// Implements: Rule 7.4 (docs/language-design.md; traced in reqs/).
// Implements: Rule 11.27 (docs/language-design.md; traced in reqs/).

import type { Expr, ModuleDecl, Stmt } from '../ir/nodes.js';
import { stageOf } from '../ir/index.js';
import { eachExpr, mapStmtExpr } from '../ir/visit.js';
import { mapExpr } from './opt/ir-transform.js';
import { checkedOperand } from './const-bind.js';
import { declaredNames } from './kernel-lower-ir/names.js';
import type { Env } from './const-value.js';

export function liftRunTimeConstants(m: ModuleDecl, floating: readonly Env[]): ModuleDecl {
  const tainted = new Set<string>();
  const taints = (e: Expr | undefined): boolean => {
    let hit = false;
    if (e !== undefined) {
      eachExpr(e, (x) => {
        hit ||=
          (x.op === 'constref' && tainted.has(x.name)) || checkedOperand(x, floating) !== undefined;
      });
    }
    return hit;
  };
  for (const c of m.consts) if (taints(c.valueExpr)) tainted.add(c.name);
  const lateVars = (m.vars ?? []).filter((v) => taints(v.init));
  if (tainted.size + lateVars.length === 0) return m;
  const taken = declaredNames(m);
  for (const x of m.externs ?? []) taken.add(x.name);
  const lifted = m.consts.filter((c) => tainted.has(c.name));
  const spelled = new Map(
    lifted.map((c) => {
      let name = `_k_${c.name.replace(/\W/g, '_')}`;
      while (taken.has(name)) name += '_';
      taken.add(name);
      return [c.name, name];
    }),
  );
  const prologue: Stmt[] = lateVars.map((v) => ({
    s: 'assign',
    target: { op: 'varref', type: v.type, name: v.name },
    expr: v.init!,
  }));
  return {
    ...m,
    consts: m.consts.filter((c) => !tainted.has(c.name)),
    vars: m.vars?.map((v) => (lateVars.includes(v) ? { ...v, init: undefined } : v)),
    funcs: m.funcs.map((fn) => {
      const used = new Set<string>();
      const read = (e: Expr): Expr =>
        mapExpr(e, (x) => {
          if (x.op !== 'constref' || !spelled.has(x.name)) return x;
          used.add(x.name);
          return { op: 'varref', type: x.type, name: spelled.get(x.name)! };
        });
      const body = [...(stageOf(fn) === undefined ? [] : prologue), ...fn.body].map((s) =>
        mapStmtExpr(s, read),
      );
      const lets: Stmt[] = [];
      for (const c of [...lifted].reverse()) {
        if (used.has(c.name))
          lets.unshift({ s: 'let', name: spelled.get(c.name)!, expr: read(c.valueExpr!) });
      }
      return { ...fn, body: [...lets, ...body] };
    }),
  };
}
