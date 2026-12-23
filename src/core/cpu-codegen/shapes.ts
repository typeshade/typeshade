import { isVectorType } from '../cpu-runtime/values.js';
import type { ShaderType } from '../ir/index.js';

export function widthOf(t: ShaderType | undefined): number | undefined {
  return t !== undefined && isVectorType(t) ? t.n : undefined;
}

export const isScalar = (t: ShaderType): boolean => t.kind === 'scalar' || t.kind === 'f64';
