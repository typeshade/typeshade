import type { Expr, ModuleDecl } from '../../ir/nodes.js';
import { constTable, spellConstant } from '../../passes/const-expr.js';
import { constValue, type Env } from '../../passes/const-value.js';
import { mapExpr } from '../../passes/opt/ir-transform.js';
import { BIT_HELPER_OF } from '../glsl-bits.js';

export function evaluateBitConstants(m: ModuleDecl): ModuleDecl {
  const env: Env = { consts: constTable(m) };
  const settle = (e: Expr): Expr => {
    if (e.op !== 'call' || e.declRef !== undefined || !Object.hasOwn(BIT_HELPER_OF, e.fn)) return e;
    const value = constValue(e, env);
    return value === undefined ? e : spellConstant(value, e.type);
  };
  return {
    ...m,
    consts: m.consts.map((c) =>
      c.valueExpr === undefined ? c : { ...c, valueExpr: mapExpr(c.valueExpr, settle) },
    ),
    vars: m.vars?.map((v) => (v.init === undefined ? v : { ...v, init: mapExpr(v.init, settle) })),
  };
}
