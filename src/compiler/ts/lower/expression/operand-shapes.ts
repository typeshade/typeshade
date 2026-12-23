import { logicalTypeKey as typeKey } from '../../optional.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { foldConstNumber } from '../../loop-bound/fold-const.js';

export function intElem(t: ShaderType): 'i32' | 'u32' | undefined {
  const k = t.kind === 'vec' ? t.elem : typeKey(t);
  return k === 'i32' || k === 'u32' ? k : undefined;
}

export function laneCount(t: ShaderType): 1 | 2 | 3 | 4 {
  return t.kind === 'vec' ? t.n : 1;
}

export function isFloatPowOperand(t: ShaderType): boolean {
  if (t.kind === 'vec') return t.elem === 'f32';
  return t.kind === 'vec64' || typeKey(t) === 'f32' || typeKey(t) === 'f64';
}

export function isWholeF32Pair(a: Expr, b: Expr, scope: LoweringScope): boolean {
  if (scope.moduleScopeKind() !== 'constant') return false;
  return [a, b].every((e) => {
    if (typeKey(e.type) !== 'f32') return false;
    const v = foldConstNumber(e, scope);
    return v !== undefined && Number.isInteger(v);
  });
}

export function exprType(expr: Expr): ShaderType {
  return expr.type;
}
