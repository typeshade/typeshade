import { type CpuValue, cloneValue } from '../../cpu-runtime.js';
import type { Place } from '../../cpu-runtime/column-element.js';
import type { Expr } from '../../ir/index.js';
import { isMemoryRoot } from './memory-writes.js';
import { rootName } from './stub-marks.js';
import type { StepCtx } from './types.js';

type Container = Record<string | number, CpuValue>;

const isContainer = (v: CpuValue | undefined): boolean => typeof v === 'object' && v !== null;

function writeWhatChanged(target: CpuValue, from: CpuValue, to: CpuValue): void {
  if (Array.isArray(from) && Array.isArray(to) && from.length !== to.length)
    (target as CpuValue[]).length = to.length;
  const into = target as unknown as Container;
  const old = from as unknown as Container;
  for (const [key, value] of Object.entries(to as unknown as Container)) {
    if (isContainer(old[key]) && isContainer(value) && isContainer(into[key]))
      writeWhatChanged(into[key]!, old[key]!, value);
    else if (!Object.is(old[key], value)) into[key] = cloneValue(value);
  }
}

export function journaledPlace(
  place: Place,
  arg: Expr,
  env: Map<string, CpuValue>,
  ctx: StepCtx,
): Place {
  const { journal } = ctx;
  const held = place.get();
  if (journal === undefined || !isContainer(held) || !isMemoryRoot(rootName(arg), env, ctx))
    return place;
  const before = cloneValue(held);
  return {
    get: () => held,
    set: (v) => {
      const after = cloneValue(held);
      journal.push({
        undo: () => writeWhatChanged(held, after, before),
        redo: () => writeWhatChanged(held, before, after),
      });
      if (v !== held) place.set(v);
    },
  };
}
