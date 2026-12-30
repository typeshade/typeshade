import type { ModuleDecl } from './nodes.js';

const inherited = new WeakMap<ModuleDecl, ReadonlySet<string>>();

export function inheritDeclaredNames(from: ModuleDecl, to: ModuleDecl): void {
  if (to === from) return;
  inherited.set(to, moduleDeclaredNames(from));
}

export function reserveNames(m: ModuleDecl, names: Iterable<string>): void {
  inherited.set(m, new Set([...(inherited.get(m) ?? []), ...names]));
}

export function moduleDeclaredNames(m: ModuleDecl): Set<string> {
  const names = new Set<string>(inherited.get(m));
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
  for (const x of m.externs ?? []) {
    if (x.spelling?.wgsl !== undefined) names.add(x.spelling.wgsl);
    if (x.spelling?.glsl !== undefined) names.add(x.spelling.glsl);
  }
  return names;
}
