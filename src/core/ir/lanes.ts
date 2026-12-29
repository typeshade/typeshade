import type { Expr } from './nodes.js';
import { f64T, type ShaderType } from './types.js';

type Member = Extract<Expr, { op: 'member' }>;
export type VectorType = Extract<ShaderType, { kind: 'vec' | 'vec64' }>;

export const LANE_LETTERS = 'xyzw';
export const LANE_FAMILIES = [LANE_LETTERS, 'rgba'] as const;
export const SWIZZLE_NAME = /^(?:[xyzw]{1,4}|[rgba]{1,4})$/;
export const LANE_NAME = /^[xyzwrgba]$/;

export const isVectorType = (t: ShaderType): t is VectorType =>
  t.kind === 'vec' || t.kind === 'vec64';

export const laneLetter = (lane: number): string => LANE_LETTERS.charAt(lane);

export function laneIndex(name: string): number {
  if (name.length !== 1) return -1;
  return Math.max(...LANE_FAMILIES.map((letters) => letters.indexOf(name)));
}

export const fieldLanes = (field: string): readonly number[] => Array.from(field, laneIndex);

export type SwizzleFault = 'count' | 'mixed' | 'letter' | 'range';

export function readSwizzle(
  names: string,
  width: number,
): readonly number[] | { readonly fault: SwizzleFault; readonly letter: string } {
  if (names.length < 1 || names.length > LANE_LETTERS.length) return { fault: 'count', letter: '' };
  const isColor = (name: string): boolean => LANE_FAMILIES[1].includes(name);
  for (const letter of names) {
    if (isColor(letter) !== isColor(names[0]!)) return { fault: 'mixed', letter };
    const lane = laneIndex(letter);
    if (lane < 0) return { fault: 'letter', letter };
    if (lane >= width) return { fault: 'range', letter };
  }
  return fieldLanes(names);
}

export function laneType(vector: VectorType, count = 1): ShaderType {
  if (count > 1) return { ...vector, n: count as VectorType['n'] };
  return vector.kind === 'vec64' ? f64T : { kind: 'scalar', scalar: vector.elem };
}

export type Swizzle = Member & { readonly base: { readonly type: VectorType } };

export const isSwizzle = (e: Expr): e is Swizzle => e.op === 'member' && isVectorType(e.base.type);

const WRITTEN = Symbol('written lanes');
type Written = Member & { readonly [WRITTEN]?: string };

export const writtenLanes = (e: Member): string => (e as Written)[WRITTEN] ?? `.${e.field}`;

export function swizzle(base: Expr, lanes: readonly number[], step?: string): Member {
  if (!isVectorType(base.type)) throw new Error(`typeshade: a ${base.type.kind} has no lanes`);
  const { n } = base.type;
  if (lanes.length === 0 || lanes.some((lane) => !(lane >= 0 && lane < n)))
    throw new Error(`typeshade: a vector of ${n} has no lanes [${lanes.join(', ')}]`);
  const inner = isSwizzle(base) ? base : undefined;
  const picked = inner === undefined ? lanes : lanes.map((lane) => laneIndex(inner.field[lane]!));
  const field = picked.map(laneLetter).join('');
  const written = `${inner ? writtenLanes(inner) : ''}${step ?? `.${lanes.map(laneLetter).join('')}`}`;
  const spelled: Pick<Written, typeof WRITTEN> =
    written === `.${field}` ? {} : { [WRITTEN]: written };
  return {
    ...inner,
    op: 'member',
    type: laneType(base.type, lanes.length),
    base: inner?.base ?? base,
    field,
    ...spelled,
  };
}

export const laneAt = (base: Expr, lane: number): Member => swizzle(base, [lane]);

export const isCanonicalLane = (e: Expr): boolean =>
  !isSwizzle(e) || !SWIZZLE_NAME.test(e.field) || (!isSwizzle(e.base) && !/[rgba]/.test(e.field));

export function memberOn(e: Member, base: Expr): Member {
  const moved: Member = { ...e, base };
  if (isCanonicalLane(moved)) return moved;
  const picked = swizzle(base, fieldLanes(e.field), writtenLanes(e));
  const lanes: Written = {
    ...picked,
    ...e,
    base: picked.base,
    field: picked.field,
    [WRITTEN]: writtenLanes(picked),
  };
  return lanes;
}
