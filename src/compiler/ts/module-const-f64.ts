import type { Expr } from '../../core/ir/nodes.js';
import { mapChildren } from '../../core/ir/visit.js';
import { exprHasF64, holdsF64 } from '../../core/passes/fp64-lower/usage.js';
import type { LoweringScope } from './context.js';
import { doubleValue, fitsF32Range, literalOf, type ValueOf } from './double-value.js';
import { convertedLit } from './typed-float-lit.js';

const constantsOf = (scope: LoweringScope): ValueOf =>
  function valueOf(ref) {
    const bound = ref.op === 'constref' ? scope.resolveIr(ref.name) : undefined;
    if (bound?.constValue !== undefined) return Number(bound.constValue);
    return bound?.valueExpr && doubleValue(bound.valueExpr, valueOf);
  };

export function foldF64ModuleConst(expr: Expr, scope: LoweringScope): number | undefined {
  const value = doubleValue(expr, constantsOf(scope));
  return typeof value === 'number' ? value : undefined;
}

export function foldDoubles(expr: Expr, scope: LoweringScope): Expr | undefined {
  const valueOf = constantsOf(scope);
  let isConstant = true;
  const folded = (e: Expr): Expr => {
    if (e.op === 'lit' || !exprHasF64(e)) return e;
    if (holdsF64(e.type) || convertsDoubles(e)) {
      const value = doubleValue(e, valueOf);
      if (value !== undefined && fitsF32Range(value)) {
        const literal = literalOf(value, e.type);
        return holdsF64(e.type) ? literal : convertedLit(literal);
      }
      isConstant &&= value !== undefined;
    }
    return mapChildren(e, folded);
  };
  const out = folded(expr);
  return isConstant ? out : undefined;
}

function convertsDoubles(e: Expr): boolean {
  if (e.op !== 'call' && e.op !== 'construct') return false;
  return ['scalar', 'vec', 'mat'].includes(e.type.kind) && e.args.some((a) => holdsF64(a.type));
}
