import type { Expr, ShaderType } from '../ir/index.js';
import type { Place } from './column-element.js';
import { hasSlot, outsideElement, typeExtent } from './element-write.js';
import { cloneValue, type CpuStruct, type CpuValue, fieldIndex, isArr } from './values.js';

type PathStep = Extract<Expr, { op: 'member' | 'index' }>;
type Zero = (t: ShaderType) => CpuValue;

export interface Located {
  readonly value: CpuValue;
  readonly inside: boolean;
}

export function isPathStep(e: Expr): e is PathStep {
  return e.op === 'member' || (e.op === 'index' && e.base.type.kind !== 'mat');
}

export function fieldOf(base: Located, field: string): Located {
  const { value, inside } = base;
  if (isArr(value) && field.length > 1)
    return { value: [...field].map((c) => value[fieldIndex(c)]) as CpuValue, inside };
  if (isArr(value)) return { value: value[fieldIndex(field)] as CpuValue, inside };
  return { value: (value as CpuStruct)[field]!, inside };
}

export function elementOf(
  base: Located,
  e: Extract<Expr, { op: 'index' }>,
  i: number,
  zero: Zero,
): Located {
  const list = base.value as unknown as CpuValue[];
  const extent = typeExtent(e.base.type);
  const inside = hasSlot(list, i, extent);
  const value = inside ? list[i]! : outsideElement(list, extent, () => zero(e.type));
  return { value, inside: base.inside && inside };
}

export function locate(e: Expr, evaluate: (e: Expr) => CpuValue, zero: Zero): Located {
  if (!isPathStep(e)) return { value: evaluate(e), inside: true };
  const base = locate(e.base, evaluate, zero);
  if (e.op === 'member') return fieldOf(base, e.field);
  return elementOf(base, e, evaluate(e.idx) as number, zero);
}

export function placeAt(inside: boolean, place: Place): Place {
  if (inside) return place;
  return { get: () => cloneValue(place.get()), set: () => undefined };
}

export function slotPlace(container: CpuValue, key: string | number): Place {
  const slots = container as unknown as Record<string | number, CpuValue>;
  return {
    get: () => slots[key]!,
    set: (v) => {
      slots[key] = v;
    },
  };
}

export function elementPlace(
  base: Located,
  target: Extract<Expr, { op: 'index' }>,
  i: number,
  zero: Zero,
): Place {
  const { value, inside } = elementOf(base, target, i, zero);
  if (inside) return slotPlace(base.value, i);
  return { get: () => cloneValue(value), set: () => undefined };
}
