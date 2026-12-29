import { type CpuValue, matColumn, setMatColumn } from '../../cpu-runtime.js';
import type { StepCtx } from './types.js';
import { matrixSlot } from '../../cpu-runtime/column-element.js';
import { hasParts, isObject } from '../shared-objects.js';
import { namesMemory } from './memory-names.js';
import { holderOf } from '../../oracle/name-place.js';

export function setSlot(
  container: Record<string | number, CpuValue>,
  key: string | number,
  value: CpuValue,
  ctx: StepCtx,
  logged: boolean,
): void {
  if (ctx.journal !== undefined && logged) {
    const before = container[key] as CpuValue;
    const after = value;
    ctx.journal.push({
      undo: () => {
        container[key] = before;
      },
      redo: (holderNow) => {
        const holder = holderNow(container);
        const taken = holder[key];
        holder[key] = after;
        return isObject(before) && isObject(taken) && isObject(after) && taken !== after
          ? { seen: before, taken, after }
          : undefined;
      },
      replacesParts: hasParts(before) && hasParts(after),
    });
  }
  container[key] = value;
}

export function setColumn(
  m: number[],
  j: number,
  rows: number,
  v: number[],
  ctx: StepCtx,
  logged: boolean,
): void {
  if (matrixSlot(m, j, rows, rows - 1) === undefined) return;
  if (ctx.journal !== undefined && logged) {
    const before = matColumn(m, j, rows);
    const after = [...v];
    ctx.journal.push({
      undo: () => setMatColumn(m, j, rows, before),
      redo: (holderNow) => void setMatColumn(holderNow(m), j, rows, after),
    });
  }
  setMatColumn(m, j, rows, v);
}

export function isMemoryRoot(
  root: string | undefined,
  env: Map<string, CpuValue>,
  ctx: StepCtx,
): boolean {
  if (root === undefined) return false;
  const holder = holderOf(root, env, ctx.vars, ctx.bindings, ctx.privates);
  if (holder === env) return namesMemory(env, root);
  return holder !== undefined && holder !== ctx.privates;
}
