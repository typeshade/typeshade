import type { FuncDecl } from '../../ir/nodes.js';
import { ATOMIC_OF } from '../kernel-lower-ir.js';
import type { KernelProof } from '../parallel-loop.js';

export function scatterTargets(
  proof: KernelProof,
  arrays: FuncDecl['params'],
): { readonly scatter: Set<string> } | { readonly noGpu: string } {
  const scatter = new Set<string>();
  for (const v of proof.loops)
    if (v.ok)
      for (const w of v.writes)
        if (w.kind === 'scatter') {
          if (ATOMIC_OF[w.op] === undefined)
            return { noGpu: `it scatters into "${w.name}" with ${w.op}, which no atomic does` };
          if (!arrays.some((p) => p.name === w.name))
            return { noGpu: `it scatters into "${w.name}", which is not a parameter` };
          scatter.add(w.name);
        }
  for (const v of proof.loops)
    if (v.ok)
      for (const w of v.writes)
        if (w.kind !== 'scatter' && scatter.has(w.name))
          return { noGpu: `a loop writes "${w.name}" in place, and another scatters into it` };
  return { scatter };
}
