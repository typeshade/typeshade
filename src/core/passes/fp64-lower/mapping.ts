import type { BinOp, CmpOp } from '../../ir/nodes.js';
import { type ShaderType, vec2fT, isF64, isVec64, isMat64, structT } from '../../ir/types.js';
import { shapeName, type Shape } from '../../fp64/df64-lib/matrix.js';
import type { Width } from '../../fp64/df64-lib/vector-types.js';
import { containsF64 } from './usage.js';

export const vec64StructT = (n: Width): ShaderType => structT(`DF64Vec${n}`);
export const mat64StructT = (shape: Shape): ShaderType => structT(`DF64Mat${shapeName(shape)}`);
export const vecFT = (n: Width): ShaderType => ({
  kind: 'vec',
  n,
  elem: 'f32',
});

export function mapType(t: ShaderType): ShaderType {
  if (isF64(t)) return vec2fT;
  if (isVec64(t)) return vec64StructT(t.n);
  if (isMat64(t)) return mat64StructT(t);
  if (t.kind === 'array' && containsF64(t.elem)) return { ...t, elem: mapType(t.elem) };
  return t;
}

export const BINOP_HELPER: Partial<Record<BinOp, string>> = {
  '+': 'add',
  '-': 'sub',
  '*': 'mul',
  '/': 'div',
  '%': 'rem',
};
export const COMPARE_HELPER: Record<CmpOp, string> = {
  '<': 'lt',
  '>': 'gt',
  '<=': 'le',
  '>=': 'ge',
  '==': 'eq',
  '!=': 'ne',
};
