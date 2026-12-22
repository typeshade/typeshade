import { type CpuValue, matColumn, setMatColumn } from '../../cpu-runtime.js';
import type { StepCtx } from './types.js';
import { matrixSlot } from '../../cpu-runtime/column-element.js';
import { hasSlot, writesInRange } from '../../cpu-runtime/element-write.js';
import type { Expr } from '../../ir/index.js';
import { namesMemory } from './memory-names.js';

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
      redo: () => {
        container[key] = after;
      },
    });
  }
  container[key] = value;
}

export function setElementSlot(
  target: Extract<Expr, { op: 'index' }>,
  list: Record<number, CpuValue>,
  i: number,
  value: CpuValue,
  ctx: StepCtx,
  logged: boolean,
): void {
  if (!writesInRange(target) || hasSlot(list, i)) setSlot(list, i, value, ctx, logged);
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
      redo: () => setMatColumn(m, j, rows, after),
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
