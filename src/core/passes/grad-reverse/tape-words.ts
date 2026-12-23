import type { StructDecl } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';

export function words(t: ShaderType, structs: ReadonlyMap<string, StructDecl>): number {
  switch (t.kind) {
    case 'scalar':
      return 1;
    case 'vec':
      return t.n;
    case 'mat':
      return t.cols * t.rows;
    case 'array':
      return (t.size ?? 0) * words(t.elem, structs);
    case 'struct':
      return (structs.get(t.name)?.fields ?? []).reduce((a, f) => a + words(f.type, structs), 0);
    default:
      return 1;
  }
}
