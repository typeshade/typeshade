import type { ShaderType } from '../../ir/types.js';

export function collectionRefusal(
  p: { name: string; type: ShaderType },
  rest: string,
): { readonly noGpu: string } {
  const kind = p.type.kind === 'collection' && p.type.value === undefined ? 'Set' : 'Map';
  return { noGpu: `it takes the ${kind} "${p.name}"${rest}` };
}
