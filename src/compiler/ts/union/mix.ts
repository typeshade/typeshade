import type { ShaderType } from '../../../core/ir/types.js';
import { f32T, typeKey } from '../../../core/ir/types.js';
import { keysOf } from '../key-types.js';
import type { CaseOperand } from './dispatch.js';

export const numberKind = (t: ShaderType): string => (keysOf(t) === undefined ? typeKey(t) : 'key');

export const isInteger = (key: string): boolean => key === 'i32' || key === 'u32';

export function converted(c: CaseOperand): CaseOperand {
  return { ...c, value: { op: 'call', type: f32T, fn: 'f32', args: [c.value] } };
}
