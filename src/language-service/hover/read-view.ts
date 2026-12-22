import ts from 'typescript';
import { vecTypeName, type VecElem } from '../ambient/vector-types.js';
import { gpuShapeKeysOfType, matrixOfShape, vectorOfShape } from '../diagnostics/gpu-shape.js';
import { spellVectorOrMatrix } from './vector-spelling.js';

export function readViewName(
  checker: ts.TypeChecker,
  type: ts.Type,
  location: ts.Node,
): string | undefined {
  if (((type as ts.ObjectType).objectFlags & ts.ObjectFlags.Mapped) === 0) return undefined;
  const [shape = ''] = gpuShapeKeysOfType(checker, type, location);
  const vector = vectorOfShape(shape);
  if (vector !== undefined) {
    const n = Number(vector.width) as 2 | 3 | 4;
    return vecTypeName(vector.elem as VecElem, n);
  }
  const matrix = matrixOfShape(shape);
  if (matrix === undefined) return undefined;
  return spellVectorOrMatrix({
    kind: 'mat',
    cols: Number(matrix.cols) as 2 | 3 | 4,
    rows: Number(matrix.rows) as 2 | 3 | 4,
    elem: matrix.elem as 'f32' | 'f64',
  });
}
