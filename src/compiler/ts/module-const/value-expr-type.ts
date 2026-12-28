import type { ShaderType } from '../../../core/ir/types.js';

export function isValueExprType(t: ShaderType): boolean {
  // Why: ANGLE does not accept the nested array type that the GLSL ES 3.00 writer spells inline.
  if (t.kind === 'array') return t.elem.kind !== 'array';
  return (
    t.kind === 'scalar' ||
    t.kind === 'vec' ||
    t.kind === 'vec64' ||
    t.kind === 'struct' ||
    t.kind === 'mat'
  );
}
