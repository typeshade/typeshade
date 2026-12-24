// Implements: Rule 6.3 (docs/language-design.md; traced in reqs/).
// Implements: Rule 6.5 (docs/language-design.md; traced in reqs/).
// Implements: Rule 7.4 (docs/language-design.md; traced in reqs/).
// Implements: Rule 11.27 (docs/language-design.md; traced in reqs/).

import type { Expr, ModuleDecl, Stmt } from '../ir/nodes.js';
import { stageOf } from '../ir/index.js';
import { eachExpr, mapStmtExpr } from '../ir/visit.js';
import { startAssignments, startInFunctions } from './const-lift/start-function.js';
import { mapExpr } from './opt/ir-transform.js';
import { collectLocals } from './opt/expr-utils/statements.js';
import { declaredNames } from './kernel-lower-ir/names.js';
import { asModuleConstant } from './constant-literals.js';

export type EntryOwner = 'module' | 'host';

export function liftRunTimeConstants(
  m: ModuleDecl,
  refused: (e: Expr) => boolean,
  settle: (initializer: Expr) => Expr = (e) => e,
  entries: EntryOwner = 'module',
): ModuleDecl {
  const taken = declaredNames(m);
  m.externs?.forEach((x) => taken.add(x.name));
  const spelled = new Map<string, string>();
  const fresh = (name: string): string => {
    const stem = name.replace(/[\W_]+/g, '_').replace(/^_|_$/g, '');
    const base = `_k_${stem || 'value'}`;
    let spelling = taken.has(base) ? `${base}_` : base;
    for (let n = 1; taken.has(spelling); n++) spelling = `${base}_${String(n)}`;
    taken.add(spelling);
    return spelling;
  };
  const spell = (name: string): void => {
    spelled.set(name, fresh(name));
  };
  const functions = new Set(m.funcs.map((f) => f.name));
  const taints = (e: Expr | undefined): boolean => {
    let hit = false;
    if (e) {
      eachExpr(e, (x) => {
        hit ||=
          (x.op === 'constref' && spelled.has(x.name)) ||
          (x.op === 'call' && functions.has(x.fn)) ||
          refused(x);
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
  const atEntry = entries === 'module' && m.funcs.some((f) => stageOf(f));
  const started =
    atEntry || lateVars.length === 0 ? m : startInFunctions(m, lateVars, fresh, settle);
  return {
    ...m,
    consts: m.consts.filter((c) => !spelled.has(c.name)),
    vars: started.vars?.map((v) =>
      lateVars.includes(v) ? { ...v, name: to(v.name), init: undefined } : v,
    ),
    funcs: started.funcs.map((fn) => {
      const used = new Set<string>();
      const own = new Set(fn.params.map((p) => p.name));
      collectLocals(fn.body, own);
      const read = (e: Expr): Expr =>
        mapExpr(e, (x) => {
          if (x.op === 'varref') return own.has(x.name) ? x : { ...x, name: to(x.name) };
          if (x.op !== 'constref' || !spelled.has(x.name)) return x;
          used.add(x.name);
          return { op: 'varref', type: x.type, name: to(x.name) };
        });
      const body = [
        ...(atEntry && stageOf(fn) ? startAssignments(lateVars, to, settle) : []),
        ...fn.body,
      ].map((s) => mapStmtExpr(s, read));
      const lets = m.consts.reduceRight<Stmt[]>(
        (acc, c) =>
          used.has(c.name)
            ? [
                { s: 'let', name: to(c.name), expr: asModuleConstant(settle(read(c.valueExpr!))) },
                ...acc,
              ]
            : acc,
        [],
      );
      return { ...fn, body: [...lets, ...body] };
    }),
  };
}
