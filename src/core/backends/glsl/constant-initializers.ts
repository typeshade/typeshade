import type { Expr, ModuleDecl } from '../../ir/nodes.js';
import { floatingEnvs, spellConstant } from '../../passes/const-expr.js';
import { eachExpr } from '../../ir/visit.js';
import { liftRunTimeConstants } from '../../passes/const-lift.js';
import { constValue, type Components } from '../../passes/const-value.js';
import { mapExpr } from '../../passes/opt/ir-transform.js';
import { BIT_HELPER_OF } from '../glsl-bits.js';
import { intHelperUses, type IntHelperUse } from '../glsl-int.js';

function callsHelper(e: Expr): boolean {
  if (e.op === 'call' && e.declRef === undefined && Object.hasOwn(BIT_HELPER_OF, e.fn)) return true;
  const uses: IntHelperUse[] = [];
  intHelperUses(e, uses);
  return uses.length > 0;
}

const same = (a: Components, b: Components | undefined): boolean =>
  b !== undefined && a.length === b.length && a.every((x, i) => x === b[i]);

function hasOnlyAbstractFloats(e: Expr): boolean {
  let abstract = true;
  eachExpr(e, (x) => {
    if (x.op === 'constref' || x.op === 'construct' || (x.op === 'call' && x.fn === 'f32'))
      abstract = false;
  });
  return abstract;
}

export function settleConstantInitializers(m: ModuleDecl): ModuleDecl {
  const envs = floatingEnvs(m);
  const settle = (e: Expr): Expr => {
    if (!callsHelper(e)) return e;
    const [exact, single] = envs.map((env) => constValue(e, env));
    const known = exact !== undefined && (hasOnlyAbstractFloats(e) || same(exact, single));
    return known ? spellConstant(exact, e.type) : e;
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
