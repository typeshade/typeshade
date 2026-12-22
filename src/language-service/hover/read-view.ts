import ts from 'typescript';
import { AMBIENT_LIB_URI } from '../host.js';
import { vecTypeName, type VecElem } from '../ambient/vector-types.js';
import { gpuShapeKeysOfType, matrixOfShape, vectorOfShape } from '../diagnostics/gpu-shape.js';
import { spellVectorOrMatrix } from './vector-spelling.js';

export function isMapped(type: ts.Type): boolean {
  return ((type as ts.ObjectType).objectFlags & ts.ObjectFlags.Mapped) !== 0;
}

export function isReadView(type: ts.Type): boolean {
  const node = type.symbol?.declarations?.[0];
  if (!isMapped(type) || node === undefined) return false;
  return (
    node.getSourceFile().fileName === AMBIENT_LIB_URI &&
    ts.findAncestor(node, ts.isTypeAliasDeclaration)?.name.text === 'ReadView'
  );
}

export function viewWhereWrittenOut(text: string, colon: number, view: string | undefined): string {
  const at = colon + ': '.length;
  return view === undefined || colon < 0 || text[at] !== '{' ? text : `${text.slice(0, at)}${view}`;
}

export function readViewName(
  checker: ts.TypeChecker,
  type: ts.Type,
  location: ts.Node,
): string | undefined {
  if (!isReadView(type)) return undefined;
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
