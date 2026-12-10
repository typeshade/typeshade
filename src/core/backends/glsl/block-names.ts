import type { ModuleDecl } from '../../ir/index.js';

export function uniformBlockNames(m: ModuleDecl): ReadonlyMap<string, string> {
  const taken = new Set<string>([
    ...m.structs.map((s) => s.name),
    ...m.bindings.map((b) => b.name),
  ]);
  const claimed = new Set<string>();
  const names = new Map<string, string>();
  for (const b of m.bindings) {
    if (b.space !== 'uniform' || b.type.kind !== 'struct') continue;
    if (!claimed.has(b.type.name)) {
      claimed.add(b.type.name);
      names.set(b.name, b.type.name);
      continue;
    }
    let name = `${b.type.name}_${b.name}`;
    while (taken.has(name) || claimed.has(name)) name += '_';
    claimed.add(name);
    names.set(b.name, name);
  }
  return names;
}
