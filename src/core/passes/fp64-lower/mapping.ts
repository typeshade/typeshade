import type { BinOp, CmpOp } from '../../ir/nodes.js';
import { F64_SCALAR_TWIN_FN, F64_VEC_TWIN_KIND } from '../../fp64/twins.js';
import {
  type ShaderType,
  vec2fT,
  isF64,
  isVec64,
  isMat64,
  structT,
  typeKey,
} from '../../ir/types.js';
import { dslError } from '../../diagnostics/error.js';
import { containsF64 } from './usage.js';

export const vec64StructName = (n: 2 | 3 | 4): string => `DF64Vec${n}`;
export const mat64StructName = (n: 2 | 3 | 4): string => `DF64Mat${n}`;
export const vecFT = (n: 2 | 3 | 4): ShaderType => ({ kind: 'vec', n, elem: 'f32' });

export function mapType(t: ShaderType): ShaderType {
  if (isF64(t)) return vec2fT;
  if (isVec64(t)) return structT(vec64StructName(t.n));
  if (isMat64(t)) return structT(mat64StructName(mat64Dim(t)));
  if (t.kind === 'array' && containsF64(t.elem))
    return {
      ...t,
      elem: mapType(t.elem),
    };
  return t;
}

export const BINOP_FN: Partial<Record<BinOp, string>> = {
  '+': 'df64_add',
  '-': 'df64_sub',
  '*': 'df64_mul',
  '/': 'df64_div',
};
export const CMP_FN: Record<CmpOp, string> = {
  '<': 'df64_lt',
  '>': 'df64_gt',
  '<=': 'df64_le',
  '>=': 'df64_ge',
  '==': 'df64_eq',
  '!=': 'df64_ne',
};
export const CALL_FN = F64_SCALAR_TWIN_FN;
export const VEC_CALL_KIND = F64_VEC_TWIN_KIND;

export const mat64Dim = (t: Extract<ShaderType, { kind: 'mat' }>): 2 | 3 | 4 => {
  if (t.cols !== t.rows) throw dslError('SD0041', `${typeKey(t)} — the df64 matrices are square`);
  return t.cols;
};

export const VEC_BINOP_FN: Partial<Record<BinOp, string>> = {
  '+': 'add',
  '-': 'sub',
  '*': 'mul',
  '/': 'div',
};
export const VEC_CMP_FN: Record<CmpOp, string> = {
  '<': 'lt',
  '>': 'gt',
  '<=': 'le',
  '>=': 'ge',
  '==': 'eq',
  '!=': 'ne',
};
