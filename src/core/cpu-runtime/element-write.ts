import type { Expr, ShaderType } from '../ir/index.js';
import type { Place } from './column-element.js';
import type { CpuValue } from './values.js';

export function isList(v: unknown): v is ArrayLike<unknown> {
  return Array.isArray(v) || (ArrayBuffer.isView(v) && !(v instanceof DataView));
}

export function hasSlot(list: unknown, i: number): list is CpuValue[] {
  return isList(list) && Number.isInteger(i) && i >= 0 && i < list.length;
}

export function hasFixedExtent(t: ShaderType): boolean {
  return t.kind === 'vec' || (t.kind === 'array' && t.size !== undefined);
}

export function setElement(list: CpuValue[], i: number, v: CpuValue): void {
  if (hasSlot(list, i)) list[i] = v;
}

export function elementPlace(list: CpuValue[], i: number, fixedExtent: boolean): Place {
  return {
    get: () => list[i] as CpuValue,
    set: (v) => {
      if (!fixedExtent) list[i] = v;
      else setElement(list, i, v);
    },
  };
}

export function writesInRange(target: Extract<Expr, { op: 'index' }>): boolean {
  return hasFixedExtent(target.base.type) || target.type.kind === 'atomic';
}
