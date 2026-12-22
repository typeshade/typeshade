import type { Expr, ModuleDecl } from '../../ir/nodes.js';
import { eachExpr } from '../../ir/visit.js';
import { constTable, spellConstant } from '../../passes/const-expr.js';
import { liftRunTimeConstants } from '../../passes/const-lift.js';
import { constValue, type Env } from '../../passes/const-value.js';
import { mapExpr } from '../../passes/opt/ir-transform.js';
import { BIT_HELPER_OF } from '../glsl-bits.js';
import { intHelperUses, type IntHelperUse } from '../glsl-int.js';

function callsHelper(e: Expr): boolean {
  if (e.op === 'call' && e.declRef === undefined && Object.hasOwn(BIT_HELPER_OF, e.fn)) return true;
  const uses: IntHelperUse[] = [];
  intHelperUses(e, uses);
  return uses.length > 0;
}

function variableNeedsHelper(m: ModuleDecl): boolean {
  const over = new Set<string>();
  const reaches = (e: Expr | undefined): boolean => {
    let hit = false;
    if (e !== undefined)
      eachExpr(e, (x) => {
        hit ||= callsHelper(x) || (x.op === 'constref' && over.has(x.name));
      });
    return hit;
  };
  for (const c of m.consts) if (reaches(c.valueExpr)) over.add(c.name);
  return m.vars?.some((v) => reaches(v.init)) ?? false;
}

export function settleConstantInitializers(m: ModuleDecl): ModuleDecl {
  const integers: Env = { consts: constTable(m) };
  const settle = (e: Expr): Expr => {
    const value = callsHelper(e) ? constValue(e, integers) : undefined;
    return value === undefined ? e : spellConstant(value, e.type);
  };
  const evaluated: ModuleDecl = {
    ...m,
    consts: m.consts.map((c) =>
      c.valueExpr === undefined ? c : { ...c, valueExpr: mapExpr(c.valueExpr, settle) },
    ),
    vars: m.vars?.map((v) => (v.init === undefined ? v : { ...v, init: mapExpr(v.init, settle) })),
  };
  return variableNeedsHelper(evaluated) ? evaluated : liftRunTimeConstants(evaluated, callsHelper);
}
