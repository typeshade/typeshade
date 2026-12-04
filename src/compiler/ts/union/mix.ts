import { f32T } from '../../../core/ir/types.js';
import type { CaseOperand } from './dispatch.js';

export const isInteger = (key: string): boolean => key === 'i32' || key === 'u32';

export function converted(c: CaseOperand): CaseOperand {
  return { ...c, value: { op: 'call', type: f32T, fn: 'f32', args: [c.value] } };
}
