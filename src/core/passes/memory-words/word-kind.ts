import type { ShaderType } from '../../ir/types.js';

export class MemoryWordsError extends Error {}

export function wordKindOf(t: ShaderType): 'u32' | 'i32' | 'vec2u' {
  return t.kind === 'atomic' ? t.elem : 'u32';
}
