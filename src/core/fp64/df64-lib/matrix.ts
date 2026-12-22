import {
  construct,
  fn,
  Let,
  member,
  structT,
  type FuncDecl,
  type ReadonlyNode,
  type ShaderType,
  type StructDecl,
} from '../../ir/index.js';
import { one } from './arithmetic.js';
import type { Pair } from './pair.js';
import { planesUnlessPastRange } from './past-range.js';
import { vectorHelpers } from './vector.js';
import { lanesOf, laneWord, pairVecT, planeOf, VEC_F32_T, type Width } from './vector-types.js';

export interface Shape {
  readonly cols: Width;
  readonly rows: Width;
}

export const shapeName = ({ cols, rows }: Shape): string =>
  cols === rows ? `${cols}` : `${cols}x${rows}`;
export const pairMatT = (shape: Shape): ShaderType => structT(`DF64Mat${shapeName(shape)}`);

export const pairMatStruct = (shape: Shape): StructDecl => ({
  name: `DF64Mat${shapeName(shape)}`,
  fields: Array.from({ length: shape.cols }, (_, j) => ({
    name: `c${j}`,
    type: pairVecT(shape.rows),
  })),
});

export function timesVector(shape: Shape): FuncDecl {
  const { cols, rows } = shape;
  const { twoProdInRange, twoSum } = vectorHelpers(rows);
  const [hi, lo] = (['hi', 'lo'] as const).map(
    (plane) =>
      (v: ReadonlyNode): Pair =>
        planeOf(rows, v, plane),
  ) as [(v: ReadonlyNode) => Pair, (v: ReadonlyNode) => Pair];
  return fn(`df64_m${shapeName(shape)}_matvec`, { m: pairMatT(shape), v: pairVecT(cols) }, (p) => {
    let sum: Pair | undefined;
    let low: Pair | undefined;
    lanesOf(cols).forEach((c, j) => {
      const column = Let(member(p.m, `c${j}`, pairVecT(rows)));
      const high = Let(laneWord(planeOf(cols, p.v, 'hi'), c));
      const product = Let(twoProdInRange({ a: hi(column), b: construct(VEC_F32_T[rows], [high]) }));
      const cross = hi(column)
        .mul(laneWord(planeOf(cols, p.v, 'lo'), c))
        .add(lo(column).mul(high));
      const rest = lo(product).add(cross.mul(one)).mul(one);
      if (sum === undefined || low === undefined) {
        sum = hi(product);
        low = Let(rest);
        return;
      }
      const next = Let(twoSum({ a: sum, b: hi(product) }));
      sum = hi(next);
      low = Let(low.add(lo(next).add(rest)));
    });
    return planesUnlessPastRange(rows, twoSum({ a: sum!, b: low! }), sum!.mul(2.0));
  }).decl;
}
