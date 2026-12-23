import type { StructDecl } from './nodes.js';
import { typeStructNames } from './collect-refs.js';

export function reachedStructs(
  starts: Iterable<string>,
  structs: ReadonlyMap<string, StructDecl>,
): ReadonlySet<string> {
  const reached = new Set<string>(starts);
  for (const name of reached)
    for (const f of structs.get(name)?.fields ?? []) typeStructNames(f.type, reached);
  return reached;
}
