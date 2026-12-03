import type { ShaderType, StructDecl } from '../ir/index.js';
import { zeroArrayIsLiteral } from '../ir/zero-array.js';
import { zeroLit } from './zero-literal.js';

export function arrayJs(
  t: Extract<ShaderType, { kind: 'array' }>,
  vals: readonly { readonly js: string }[],
  structs: ReadonlyMap<string, StructDecl>,
): string {
  if (vals.length > 0) return `[${vals.map((v) => v.js).join(', ')}]`;
  const elem = zeroLit(t.elem, structs);
  const size = t.size ?? 0;
  if (!zeroArrayIsLiteral(size, elem.length + 2))
    return `Array.from({ length: ${size} }, () => ${elem})`;
  return `[${Array.from({ length: size }, () => elem).join(', ')}]`;
}
