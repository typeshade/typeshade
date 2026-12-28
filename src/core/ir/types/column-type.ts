import type { ShaderType } from './shader-type.js';

export const columnTypeOf = (t: Extract<ShaderType, { kind: 'mat' }>): ShaderType =>
  t.elem === 'f64' ? { kind: 'vec64', n: t.rows } : { kind: 'vec', n: t.rows, elem: 'f32' };
