import type { ShaderType } from '../../core/ir/types.js';
import { F32_MAX } from '../../core/f32-max.js';
import { logicalTypeKey as typeKey } from './optional.js';

export function foldFloatLit(
  type: ShaderType,
  bop: '+' | '-' | '*' | '/',
  a: number,
  b: number,
): number | undefined {
  const v = bop === '+' ? a + b : bop === '-' ? a - b : bop === '*' ? a * b : a / b;
  if (bop === '/' && b === 0) return undefined;
  return typeKey(type) === 'f32' && Number.isFinite(v) && Math.abs(v) > F32_MAX ? undefined : v;
}
