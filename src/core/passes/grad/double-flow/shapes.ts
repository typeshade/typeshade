import type { Expr, StructDecl } from '../../../ir/nodes.js';
import type { ShaderType } from '../../../ir/types.js';
import { holdsF64 } from '../../fp64-lower/usage.js';
import { isDiffType } from '../tangent-types.js';

export type Part = Extract<Expr, { op: 'member' | 'index' }>;

const MOST_ELEMENTS = 64;
const LANES = 'xyzwrgba';

export const isVector = (t: ShaderType): t is Extract<ShaderType, { kind: 'vec' | 'vec64' }> =>
  t.kind === 'vec' || t.kind === 'vec64';

export const holdsParts = (t: ShaderType): boolean =>
  t.kind === 'struct' || t.kind === 'array' || t.kind === 'storage-texture';

export const carries = (t: ShaderType): boolean => isDiffType(t) || holdsF64(t) || holdsParts(t);

export const isProduct = (e: Extract<Expr, { op: 'binop' }>): boolean =>
  e.bop === '*' &&
  (e.a.type.kind === 'mat' || e.b.type.kind === 'mat') &&
  [e.a.type, e.b.type].every((t) => t.kind === 'mat' || isVector(t));

export class Shapes {
  private readonly fields: ReadonlyMap<string, readonly string[]>;

  constructor(structs: readonly StructDecl[]) {
    this.fields = new Map(structs.map((d) => [d.name, d.fields.map((field) => field.name)]));
  }

  countOf(t: ShaderType): number | undefined {
    if (isVector(t)) return t.n;
    if (t.kind === 'mat') return t.cols;
    if (t.kind === 'struct') return this.fields.get(t.name)?.length;
    return t.kind === 'array' && t.size !== undefined && t.size <= MOST_ELEMENTS
      ? t.size
      : undefined;
  }

  placesOf(e: Part): readonly number[] | undefined {
    const places = this.writtenPlaces(e);
    return places?.every((i) => i >= 0) ? places : undefined;
  }

  private writtenPlaces(e: Part): readonly number[] | undefined {
    if (e.op === 'index')
      return e.idx.op === 'lit' && typeof e.idx.value === 'number' ? [e.idx.value] : undefined;
    if (isVector(e.base.type)) return [...e.field].map((lane) => LANES.indexOf(lane) % 4);
    return e.base.type.kind === 'struct'
      ? [this.fields.get(e.base.type.name)?.indexOf(e.field) ?? -1]
      : undefined;
  }
}
