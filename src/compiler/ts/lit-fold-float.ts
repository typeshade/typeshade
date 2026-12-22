import type { ShaderType } from '../../core/ir/types.js';
import { isF64 } from '../../core/ir/types.js';

export function foldFloatLit(
  type: ShaderType,
  bop: '+' | '-' | '*' | '/' | '%',
  a: number,
  b: number,
): number | undefined {
  if ((bop === '/' || bop === '%') && b === 0) return undefined;
  const v =
    bop === '+' ? a + b : bop === '-' ? a - b : bop === '*' ? a * b : bop === '/' ? a / b : a % b;
  return Number.isFinite(isF64(type) ? v : Math.fround(v)) ? v : undefined;
}
