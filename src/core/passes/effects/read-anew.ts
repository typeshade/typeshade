import type { FuncDecl } from '../../ir/index.js';
import type { FnWrites, WriteFacts } from '../effects.js';

const readAnewOf = new WeakMap<FnWrites, ReadonlySet<string>>();

export function recordCallsReadAnew(
  writes: FnWrites,
  facts: ReadonlyMap<FuncDecl, WriteFacts>,
  readAnewIntrinsics: ReadonlySet<string>,
): void {
  const declared = new Set([...facts.keys()].map((f) => f.name));
  const found = new Set<string>();
  let before = -1;
  while (found.size !== before) {
    before = found.size;
    for (const [f, { calls }] of facts)
      if (
        calls.some((x) =>
          x.declRef !== undefined || declared.has(x.fn)
            ? found.has(x.fn)
            : readAnewIntrinsics.has(x.fn),
        )
      )
        found.add(f.name);
  }
  readAnewOf.set(writes, found);
}

export const readsAnew = (fn: string, writes: FnWrites): boolean =>
  readAnewOf.get(writes)?.has(fn) === true;
