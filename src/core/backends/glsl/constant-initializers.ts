import type { Expr, ModuleDecl } from '../../ir/nodes.js';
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

export function settleConstantInitializers(m: ModuleDecl): ModuleDecl {
  const env: Env = { consts: constTable(m, Number), round: Number };
  const settle = (e: Expr): Expr => {
    if (!callsHelper(e)) return e;
    const value = constValue(e, env);
    return value === undefined ? e : spellConstant(value, e.type);
  };
  const evaluated: ModuleDecl = {
    ...m,
    consts: m.consts.map((c) =>
      c.valueExpr === undefined ? c : { ...c, valueExpr: mapExpr(c.valueExpr, settle) },
    ),
    vars: m.vars?.map((v) => (v.init === undefined ? v : { ...v, init: mapExpr(v.init, settle) })),
  };
  return liftRunTimeConstants(evaluated, callsHelper);
}
