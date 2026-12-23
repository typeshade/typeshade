// Implements: Rule 6.12

import type { ConstDecl, FuncDecl, ModuleVarDecl, StructDecl } from '../../../core/ir/nodes.js';

export interface Declarations {
  readonly funcs: readonly FuncDecl[];
  readonly consts: readonly ConstDecl[];
  readonly vars: readonly ModuleVarDecl[];
  readonly structs: readonly StructDecl[];
}

type Kind = 'call' | 'constref' | 'varref' | 'struct';

type Renames = ReadonlyMap<Kind, ReadonlyMap<string, string>>;

interface Node {
  name?: unknown;
  fn?: unknown;
  op?: unknown;
  kind?: unknown;
  host?: unknown;
}

function eachNode(root: unknown, seen: Set<object>, visit: (node: Node) => void): void {
  if (typeof root !== 'object' || root === null || seen.has(root)) return;
  seen.add(root);
  visit(root as Node);
  for (const child of Object.values(root)) eachNode(child, seen, visit);
}

function renamesFor(module: Declarations, hosts: ReadonlySet<string>): Renames {
  const used = new Set(hosts);
  eachNode(module, new Set(), (n) => {
    if (typeof n.name === 'string') used.add(n.name);
    if (typeof n.fn === 'string') used.add(n.fn);
  });
  const renames = (decls: readonly { readonly name: string }[]): ReadonlyMap<string, string> => {
    const map = new Map<string, string>();
    for (const { name } of decls) {
      if (!hosts.has(name)) continue;
      const base = name.replace(/_{2,}/g, '_').replace(/_+$/, '');
      let fresh = `${base}_1`;
      for (let n = 2; used.has(fresh); n++) fresh = `${base}_${n}`;
      used.add(fresh);
      map.set(name, fresh);
    }
    return map;
  };
  return new Map<Kind, ReadonlyMap<string, string>>([
    ['call', renames(module.funcs)],
    ['constref', renames(module.consts)],
    ['varref', renames(module.vars)],
    ['struct', renames(module.structs)],
  ]);
}

function renameReference(n: Node, renames: Renames): void {
  if (n.op === 'call' && n.host !== true) {
    n.fn = renames.get('call')!.get(n.fn as string) ?? n.fn;
  } else if (n.op === 'constref' || n.op === 'varref') {
    n.name = renames.get(n.op)!.get(n.name as string) ?? n.name;
  } else if (n.kind === 'struct') {
    n.name = renames.get('struct')!.get(n.name as string) ?? n.name;
  }
}

export function giveWayToHosts(module: Declarations, hosts: ReadonlySet<string>): void {
  const renames = renamesFor(module, hosts);
  if ([...renames.values()].every((map) => map.size === 0)) return;
  eachNode(module, new Set(), (n) => renameReference(n, renames));
  const rename = (decls: readonly { readonly name: string }[], kind: Kind): void => {
    for (const d of decls as { name: string }[]) d.name = renames.get(kind)!.get(d.name) ?? d.name;
  };
  rename(module.funcs, 'call');
  rename(module.consts, 'constref');
  rename(module.vars, 'varref');
  rename(module.structs, 'struct');
}
