export type Kind = 'f' | 'i' | 'u' | 'b';

export type Kinds = ReadonlySet<Kind>;

export const ANY_KINDS: Kinds = new Set<Kind>(['f', 'i', 'u', 'b']);

export const ANY_EXTENT = 'N';

export interface Shape {
  readonly cls: string;
  readonly extent: string;
  readonly kinds: Kinds;
}

export const scalarShape = (kinds: Kinds): Shape => ({ cls: 'scalar', extent: '', kinds });

export const vecShape = (extent: string, kinds: Kinds): Shape => ({ cls: 'vec', extent, kinds });

export const KIND_OF_NAME: Readonly<Record<string, Kind>> = {
  f32: 'f',
  f16: 'f',
  AbstractFloat: 'f',
  i32: 'i',
  AbstractInt: 'i',
  u32: 'u',
  bool: 'b',
};

export const isConcreteScalarName = (name: string): boolean => name in KIND_OF_NAME;

export function intersects(a: Kinds, b: Kinds): boolean {
  for (const kind of a) if (b.has(kind)) return true;
  return false;
}

const NAMED_SIZES = /^([A-Z])x([A-Z])$/;
const WRITTEN_SIZES = /^([234])x([234])$/;

function namedSizesTake(named: string, written: string): boolean {
  const names = NAMED_SIZES.exec(named);
  const sizes = WRITTEN_SIZES.exec(written);
  return names !== null && sizes !== null && (names[1] !== names[2] || sizes[1] === sizes[2]);
}

export function extentsAgree(a: string, b: string): boolean {
  return a === ANY_EXTENT || b === ANY_EXTENT || a === b || namedSizesTake(a, b);
}

export function shapesAgree(spec: Shape, row: Shape): boolean {
  return (
    spec.cls === row.cls &&
    extentsAgree(spec.extent, row.extent) &&
    intersects(spec.kinds, row.kinds)
  );
}
