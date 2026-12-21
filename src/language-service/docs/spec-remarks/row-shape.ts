import type { CoreDefRow } from '../../../core/builtins/coredef-types.js';
import { scalarDomain, type TypeshadeScalar } from '../../../core/builtins/row-types.js';
import {
  ANY_EXTENT,
  ANY_KINDS,
  scalarShape,
  vecShape,
  type Kind,
  type Kinds,
  type Shape,
} from './shape.js';

type Matchers = Readonly<Record<string, readonly string[]>>;

const KIND_OF_SCALAR: Readonly<Record<TypeshadeScalar, Kind>> = {
  f32: 'f',
  i32: 'i',
  u32: 'u',
  bool: 'b',
};

function kindsOfRowName(row: CoreDefRow, name: string, matchers: Matchers): Kinds | undefined {
  if (name in row.implicit) {
    const domain = scalarDomain(row.implicit[name]!, matchers);
    return domain.length === 0 ? undefined : new Set(domain.map((s) => KIND_OF_SCALAR[s]));
  }
  const domain = scalarDomain(name, matchers);
  return domain.length === 0 ? undefined : new Set(domain.map((s) => KIND_OF_SCALAR[s]));
}

const extentOf = (row: CoreDefRow, n: string): string => (n in row.implicit ? ANY_EXTENT : n);

export function rowParameterShape(row: CoreDefRow, type: string, matchers: Matchers): Shape {
  const vec = /^vec<(\w+),\s*(\w+)>$|^vec([234])<(\w+)>$/.exec(type);
  if (vec !== null) {
    const extent = vec[1] === undefined ? vec[3]! : extentOf(row, vec[1]);
    const kinds = kindsOfRowName(row, vec[2] ?? vec[4]!, matchers);
    if (kinds !== undefined) return vecShape(extent, kinds);
  }
  const atomic = /^ptr<\s*\w+\s*,\s*atomic<(.+)>\s*,\s*\w+\s*>$/.exec(type);
  if (atomic !== null) {
    const element = atomic[1]!;
    if (/^vec[234]</.test(element))
      return { cls: `atomic:${element}`, extent: '', kinds: ANY_KINDS };
    const kinds = kindsOfRowName(row, element, matchers);
    if (kinds !== undefined) return { cls: 'atomic', extent: '', kinds };
  }
  if (/^ptr<\s*\w+\s*,\s*runtime_array<.+>\s*,\s*\w+\s*>$/.test(type))
    return { cls: 'runtimeArray', extent: '', kinds: ANY_KINDS };
  if (/^\w+$/.test(type)) {
    const kinds = kindsOfRowName(row, type, matchers);
    if (kinds !== undefined) return scalarShape(kinds);
  }
  return { cls: `opaque:${type}`, extent: '', kinds: ANY_KINDS };
}

export const rowParameterShapes = (row: CoreDefRow, matchers: Matchers): readonly Shape[] =>
  row.params.map((p) => rowParameterShape(row, p.type, matchers));
