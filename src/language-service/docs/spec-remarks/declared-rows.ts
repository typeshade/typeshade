import type { CoreDefRow } from '../../../core/builtins/coredef-types.js';
import { COREDEF } from '../../../core/builtins/coredef.js';
import { rowParameterShapes } from './row-shape.js';
import {
  ANY_EXTENT,
  ANY_KINDS,
  KIND_OF_NAME,
  scalarShape,
  shapesAgree,
  vecShape,
  type Kinds,
  type Shape,
} from './shape.js';

interface Declared {
  readonly typeParameters: readonly {
    readonly name: string;
    readonly constraint: string | undefined;
  }[];
  readonly parameters: readonly { readonly type: string }[];
}

const kindsOf = (name: string): Kinds =>
  name in KIND_OF_NAME ? new Set([KIND_OF_NAME[name]!]) : ANY_KINDS;

const SUFFIX_KIND: Readonly<Record<string, string>> = { i: 'i32', u: 'u32', b: 'bool' };

function shapesOfText(text: string): readonly Shape[] | undefined {
  const members = text.split('|').map((member) => member.trim());
  const shapes: Shape[] = [];
  for (const member of members) {
    const vec = /^vec([234])([iub]?)(f|f64)?$/.exec(member);
    if (member === 'number') shapes.push(scalarShape(ANY_KINDS));
    else if (member in KIND_OF_NAME) shapes.push(scalarShape(kindsOf(member)));
    else if (vec !== null) shapes.push(vecShape(vec[1]!, kindsOf(SUFFIX_KIND[vec[2]!] ?? 'f32')));
    else if (member === 'Numeric')
      shapes.push(scalarShape(ANY_KINDS), vecShape(ANY_EXTENT, ANY_KINDS));
    else if (member === 'Vec64Any') shapes.push(vecShape(ANY_EXTENT, kindsOf('f32')));
    else return undefined;
  }
  return shapes;
}

export function rowsOfDeclaration(
  rows: readonly CoreDefRow[],
  { typeParameters, parameters }: Declared,
): readonly CoreDefRow[] {
  const constraints = new Map(typeParameters.map((t) => [t.name, t.constraint]));
  return rows.filter((row) => {
    if (row.params.length !== parameters.length) return false;
    const bound = new Map<string, Shape>();
    return rowParameterShapes(row, COREDEF.matchers).every((shape, i) => {
      const { type } = parameters[i]!;
      const isGeneric = constraints.has(type);
      const declared = shapesOfText(isGeneric ? (constraints.get(type) ?? '') : type);
      if (declared !== undefined && !declared.some((d) => shapesAgree(d, shape))) return false;
      if (!isGeneric) return true;
      const earlier = bound.get(type) ?? shape;
      bound.set(type, earlier);
      return earlier.cls === shape.cls && earlier.extent === shape.extent;
    });
  });
}
