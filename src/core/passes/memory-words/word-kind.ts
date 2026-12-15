import type { ShaderType } from '../../ir/types.js';

export class MemoryWordsError extends Error {}

export function wordKindOf(fn: string, t: ShaderType): 'u32' | 'i32' {
  if (t.kind !== 'atomic') return 'u32';
  if (t.elem === 'vec2u')
    throw new MemoryWordsError(
      `${fn} on an atomic<vec2u> has no WebGL2 pass-program form yet (Rule 11.8, change 0194); it runs on WebGPU where the device has the atomic-vec2u-min-max feature`,
    );
  return t.elem;
}
