// Implements: Rule 6.3 (docs/language-design.md; traced in reqs/).
// Implements: Rule 6.5 (docs/language-design.md; traced in reqs/).
// Implements: Rule 7.4 (docs/language-design.md; traced in reqs/).
// Implements: Rule 11.27 (docs/language-design.md; traced in reqs/).

import type { Expr, ModuleDecl, Stmt } from '../ir/nodes.js';
import { stageOf } from '../ir/index.js';
import { eachExpr, mapStmtExpr } from '../ir/visit.js';
import { mapExpr } from './opt/ir-transform.js';
import { checkedOperand } from './const-bind.js';
import { collectLocals } from './opt/expr-utils/statements.js';
import { declaredNames } from './kernel-lower-ir/names.js';
import { predeclaredFunctionNames } from './predeclared-names.js';
import type { Env } from './const-value.js';

export function liftRunTimeConstants(m: ModuleDecl, floating: readonly Env[]): ModuleDecl {
  const taken = declaredNames(m);
  m.externs?.forEach((x) => taken.add(x.name));
  const spelled = new Map<string, string>();
  const fresh = (stem: string): string => {
    while (taken.has(stem)) stem += '_';
    taken.add(stem);
    return stem;
  };
  const spell = (name: string): void => {
    spelled.set(name, fresh(`_k_${name.replace(/\W/g, '_')}`));
  };
  const callable = (name: string): boolean =>
    predeclaredFunctionNames('wgsl').has(name) ||
    predeclaredFunctionNames('glsl').has(name) ||
    m.structs.some((st) => st.name === name);
  const taints = (e: Expr | undefined): boolean => {
    let hit = false;
    if (e) {
      eachExpr(e, (x) => {
        hit ||= (x.op === 'constref' && spelled.has(x.name)) || !!checkedOperand(x, floating);
      });
    }
    return hit;
  };
  for (const c of m.consts) if (taints(c.valueExpr)) spell(c.name);
  const lateVars = (m.vars ?? []).filter((v) => taints(v.init));
  if (spelled.size + lateVars.length === 0) return m;
  for (const v of lateVars)
    if (m.funcs.some((f) => stageOf(f) && f.params.some((p) => p.name === v.name))) spell(v.name);
  const to = (name: string): string => spelled.get(name) ?? name;
  return {
    ...m,
    consts: m.consts.filter((c) => !spelled.has(c.name)),
    vars: m.vars?.map((v) =>
      lateVars.includes(v) ? { ...v, name: to(v.name), init: undefined } : v,
    ),
    funcs: m.funcs.map((fn) => {
      const used = new Set<string>();
      const own = new Set(fn.params.map((p) => p.name));
      collectLocals(fn.body, own);
      const aside = new Map(
        (stageOf(fn) ?? 'compute') === 'compute'
          ? fn.params.filter((p) => callable(p.name)).map((p) => [p.name, fresh(`${p.name}_`)])
          : [],
      );
      const as = (name: string): string => aside.get(name) ?? name;
      const read = (e: Expr): Expr =>
        mapExpr(e, (x) => {
          if (x.op === 'param') return { ...x, name: as(x.name) };
          if (x.op === 'varref') return { ...x, name: own.has(x.name) ? as(x.name) : to(x.name) };
          if (x.op !== 'constref' || !spelled.has(x.name)) return x;
          used.add(x.name);
          return { op: 'varref', type: x.type, name: to(x.name) };
        });
      const body = [
        ...(stageOf(fn)
          ? lateVars.map((v): Stmt => ({
              s: 'assign',
              target: { op: 'varref', type: v.type, name: to(v.name) },
              expr: v.init!,
            }))
          : []),
        ...fn.body,
      ].map((s) => mapStmtExpr(s, read));
      const lets = m.consts.reduceRight<Stmt[]>(
        (acc, c) =>
          used.has(c.name)
            ? [{ s: 'let', name: to(c.name), expr: read(c.valueExpr!) }, ...acc]
            : acc,
        [],
      );
      return {
        ...fn,
        params: fn.params.map((p) => ({ ...p, name: as(p.name) })),
        body: [...lets, ...body],
      };
    }),
  };
}
