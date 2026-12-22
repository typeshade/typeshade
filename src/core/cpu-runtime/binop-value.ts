import type { BinOp, ShaderType } from '../ir/index.js';
import { numKindOf } from './convert.js';
import { matMulShaped, matVecShaped, vecMatShaped } from './matrix.js';
import { applyBin } from './operators.js';
import { type CpuValue, isVectorType } from './values.js';

export function binopValue(
  bop: BinOp,
  a: CpuValue,
  b: CpuValue,
  at: ShaderType,
  bt: ShaderType,
  result: ShaderType,
): CpuValue {
  if (bop === '*' && at.kind === 'mat' && isVectorType(bt))
    return matVecShaped(a as number[], b as number[], at.cols, at.rows);
  if (bop === '*' && at.kind === 'mat' && bt.kind === 'mat')
    return matMulShaped(a as number[], b as number[], at.cols, at.rows, bt.cols);
  if (bop === '*' && isVectorType(at) && bt.kind === 'mat')
    return vecMatShaped(a as number[], b as number[], bt.cols, bt.rows);
  return applyBin(bop, a, b, numKindOf(result));
}
