import { type CpuValue, matColumn, setMatColumn } from '../../cpu-runtime.js';
import type { StepCtx } from './types.js';
import { matrixSlot } from '../../cpu-runtime/column-element.js';
import { namesMemory } from './memory-names.js';

const isHolder = (v: CpuValue | undefined): v is CpuValue & object =>
  typeof v === 'object' && v !== null;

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
        const old = holder[key];
        holder[key] = after;
        return isHolder(old) && isHolder(after) && old !== after ? [old, after] : undefined;
      },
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
  if (env.has(root)) return namesMemory(env, root);
  return !(root in ctx.privates) && (root in ctx.bindings || root in ctx.vars);
}
