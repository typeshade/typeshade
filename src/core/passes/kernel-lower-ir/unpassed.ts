import type { FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { chosenHandlesFrom } from '../chosen-handles.js';
import { effectsOf, fnReads, fnWrites } from '../effects.js';

export function notBound(f: FuncDecl, m: ModuleDecl): string | undefined {
  const moduleNames = new Set([
    ...m.bindings.map((b) => b.name),
    ...[...(m.vars ?? []), ...(m.externs ?? [])].map((v) => v.name),
  ]);
  const reached = [...(fnReads(m).get(f.name) ?? []), ...effectsOf(f.name, fnWrites(m)).outside];
  const name = reached.find((n) => moduleNames.has(n));
  if (name !== undefined) return `it reaches "${name}", which the call does not pass`;
  const [chosen] = chosenHandlesFrom(m, [f]);
  return (
    chosen && `"${chosen.in.name}" chooses between two textures, and no shader variable holds one`
  );
}
