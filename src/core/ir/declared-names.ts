import type { ModuleDecl } from './nodes.js';

export function moduleDeclaredNames(m: ModuleDecl): Set<string> {
  const names = new Set<string>();
  const groups: readonly (readonly { readonly name: string }[])[] = [
    m.funcs,
    m.bindings,
    m.consts,
    m.structs,
    m.vars ?? [],
    m.externs ?? [],
    m.overrides ?? [],
  ];
  for (const group of groups) for (const d of group) names.add(d.name);
  return names;
}
