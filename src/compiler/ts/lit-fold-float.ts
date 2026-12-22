import { F32_MAX } from '../../core/f32-max.js';

export function foldFloatLit(
  bop: '+' | '-' | '*' | '/' | '%',
  a: number,
  b: number,
): number | undefined {
  if ((bop === '/' || bop === '%') && b === 0) return undefined;
  const v =
    bop === '+' ? a + b : bop === '-' ? a - b : bop === '*' ? a * b : bop === '/' ? a / b : a % b;
  return Math.abs(v) > F32_MAX ? undefined : v;
}
