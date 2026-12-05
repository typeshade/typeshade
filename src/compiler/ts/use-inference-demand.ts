import type { ShaderType } from '../../core/ir/types.js';
import { logicalTypeKey as typeKey } from './optional.js';
import type { Demand } from './use-inference.js';

export const counterDefaultI32: ShaderType = { kind: 'scalar', scalar: 'i32' };

export function demandOfType(type: ShaderType): Demand | undefined {
  if (type === counterDefaultI32) return 'int';
  if (type.kind === 'array') return demandOfType(type.elem);
  if (type.kind === 'f64' || type.kind === 'vec64') return 'f64';
  if (type.kind === 'vec') return type.elem === 'f32' ? 'f32' : type.elem === 'i32' ? 'i32' : 'u32';
  const key = typeKey(type);
  return key === 'i32' || key === 'u32' || key === 'f32' ? key : undefined;
}
