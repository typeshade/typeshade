import type { FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { structsWithHandles } from '../caller-memory.js';
import { fnReads } from '../effects.js';
import { keepsHandle } from '../held-handles.js';
import { reachFrom } from '../stage-bindings.js';

export function notBound(f: FuncDecl, m: ModuleDecl): string | undefined {
  const moduleNames = new Set([
    ...m.bindings.map((b) => b.name),
    ...[...(m.vars ?? []), ...(m.externs ?? [])].map((v) => v.name),
  ]);
  const name = [...(fnReads(m).get(f.name) ?? [])].find((n) => moduleNames.has(n));
  if (name !== undefined) return `it reaches "${name}", which the call does not pass`;
  const { fns } = reachFrom(m, [f]);
  const holders = structsWithHandles(m.structs);
  const keeper = m.funcs.find((x) => fns.has(x.name) && keepsHandle(x, holders));
  return keeper && `"${keeper.name}" holds a texture as a value, and no shader variable holds one`;
}
