import type { ShaderType } from '../../core/ir/types.js';
import { vecTypeName } from '../ambient/vector-types.js';
import type { VecElem } from '../ambient/vector-types.js';

export function spellVectorOrMatrix(t: ShaderType): string | undefined {
  switch (t.kind) {
    case 'vec':
      return vecTypeName(t.elem as VecElem, t.n as 2 | 3 | 4);
    case 'vec64':
      return vecTypeName('f64', t.n as 2 | 3 | 4);
    case 'mat':
      return t.elem === 'f64' ? `mat${t.cols}x${t.rows}<f64>` : `mat${t.cols}x${t.rows}`;
    default:
      return undefined;
  }
}
