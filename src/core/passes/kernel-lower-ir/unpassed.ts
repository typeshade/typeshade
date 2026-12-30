import type { FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { shownNameOf } from '../../ir/shown-name.js';
import { structsWithHandles } from '../caller-memory.js';
import { fnReads } from '../effects.js';
import { keepsHandle } from '../held-handles.js';
import { reachFrom } from '../stage-bindings.js';

export function notBound(f: FuncDecl, m: ModuleDecl): string | undefined {
  const outside = [...m.bindings, ...(m.vars ?? []), ...(m.externs ?? [])];
  for (const name of fnReads(m).get(f.name) ?? []) {
    const reached = outside.find((d) => d.name === name);
    if (reached) return `it reaches "${shownNameOf(reached)}", which the call does not pass`;
  }
  const { fns } = reachFrom(m, [f]);
  const holders = structsWithHandles(m.structs);
  const keeper = m.funcs.find((x) => fns.has(x.name) && keepsHandle(x, holders));
  return keeper && `"${keeper.name}" holds a texture as a value, and no shader variable holds one`;
}
