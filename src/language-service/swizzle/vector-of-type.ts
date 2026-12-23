import type { Node } from 'typescript/ast';
import type { Type } from 'typescript/sync';
import { VEC_TYPE_ELEM, vecTypeName, type VecElem } from '../ambient/vector-types.js';
import { gpuShapeKeysOfType, vectorOfShape } from '../diagnostics/gpu-shape.js';
import { mappedSourceOf } from '../hover/read-view.js';
import { AMBIENT_PROGRAM_PATH } from '../session/program-paths.js';
import type { ProgramView } from '../session/program-view.js';

function libraryInterfaceOf(type: Type): string | undefined {
  const symbol = type.getSymbol();
  return symbol !== undefined &&
    VEC_TYPE_ELEM.has(symbol.name) &&
    symbol.declarations.some((handle) => handle.path === AMBIENT_PROGRAM_PATH)
    ? symbol.name
    : undefined;
}

export function vectorOfType(view: ProgramView, type: Type, at: Node): string | undefined {
  const named = libraryInterfaceOf(mappedSourceOf(type) ?? type);
  if (named !== undefined) return named;
  const [shape = ''] = gpuShapeKeysOfType(view.checker, type, at);
  const vector = vectorOfShape(shape);
  return vector === undefined
    ? undefined
    : vecTypeName(vector.elem as VecElem, vector.width as 2 | 3 | 4);
}
