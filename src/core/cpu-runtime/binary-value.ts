import type { Expr } from '../ir/index.js';
import { matMulShaped, matVecShaped, vecMatShaped } from './matrix.js';
import { applyBin } from './operators.js';
import { numKindOf } from './convert.js';
import { isVectorType } from '../ir/lanes.js';
import type { CpuValue } from './values.js';

export function binaryValue(e: Extract<Expr, { op: 'binop' }>, a: CpuValue, b: CpuValue): CpuValue {
  const [left, right] = [e.a.type, e.b.type];
  if (e.bop === '*' && left.kind === 'mat' && isVectorType(right))
    return matVecShaped(a as number[], b as number[], left.cols, left.rows);
  if (e.bop === '*' && left.kind === 'mat' && right.kind === 'mat')
    return matMulShaped(a as number[], b as number[], left.cols, left.rows, right.cols);
  if (e.bop === '*' && isVectorType(left) && right.kind === 'mat')
    return vecMatShaped(a as number[], b as number[], right.cols, right.rows);
  return applyBin(e.bop, a, b, numKindOf(e.type));
}
