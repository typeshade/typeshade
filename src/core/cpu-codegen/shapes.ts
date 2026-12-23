import type { ShaderType } from '../ir/index.js';

export function widthOf(t: ShaderType | undefined): number | undefined {
  return t !== undefined && (t.kind === 'vec' || t.kind === 'vec64') ? t.n : undefined;
}

export const isScalar = (t: ShaderType): boolean => t.kind === 'scalar' || t.kind === 'f64';
