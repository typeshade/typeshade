import { atomicStep } from '../scalar-arith.js';
import { readMemory } from './memory-io.js';
import type { Inv, RunState } from './run-state.js';

export async function resolveAtomic(s: RunState, inv: Inv, pc: number): Promise<void> {
  const rq = s.p.requests[pc]!;
  const o = inv.index * 3;
  let m = s.resolving.get(rq.root);
  if (m === undefined) s.resolving.set(rq.root, (m = await readMemory(s, rq.root)));
  const root = s.p.roots[rq.root]!;
  const [sx, sy, sz] = s.p.workgroupSize;
  const copy = root.space === 'workgroup' ? Math.floor(inv.index / (sx * sy * sz)) * root.fixed : 0;
  const word = copy + s.requests[o]!;
  const signed = (b: number): number => (rq.elem === 'i32' ? b | 0 : b >>> 0);
  const old = signed(m[word]!);
  const step = atomicStep(
    rq.fn,
    old,
    signed(s.requests[o + 1]!),
    rq.elem,
    signed(s.requests[o + 2]!),
  );
  m[word] = step.next >>> 0;
  if (rq.result === undefined) return;
  s.pending = true;
  const at = inv.index * 4 + 1;
  if (rq.pair) {
    const r = step.result as { old_value: number; exchanged: boolean };
    s.control[at] = r.old_value >>> 0;
    s.control[at + 1] = r.exchanged ? 1 : 0;
  } else s.control[at] = (step.result as number) >>> 0;
}
