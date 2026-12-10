import type { ShaderType } from '../../core/ir/types.js';
import { logicalTypeKey as typeKey } from './optional.js';

export function isIntScalar(t: ShaderType): boolean {
  const k = typeKey(t);
  return k === 'i32' || k === 'u32';
}

export function fitsTarget(v: number, target: ShaderType): boolean {
  if (!Number.isInteger(v)) return false;
  return typeKey(target) === 'u32'
    ? v >= 0 && v <= 4294967295
    : v >= -2147483648 && v <= 2147483647;
}

export function intLiteralRangeMessage(value: number, target: ShaderType): string {
  const k = typeKey(target);
  const range = k === 'u32' ? '0 to 4294967295' : '-2147483648 to 2147483647';
  return `The value has to fit: ${String(value)} is outside ${k}, which holds ${range} (§13).`;
}
