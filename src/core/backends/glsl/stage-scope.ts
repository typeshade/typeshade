import type { ModuleDecl, FuncDecl } from '../../ir/index.js';
import { stageOf } from '../../ir/index.js';
import { typeStructNames } from '../../ir/collect-refs.js';
import { bodyHasRaw } from '../../passes/opt/dce.js';
import { reachFrom } from '../../passes/stage-bindings.js';

export const isEntry = (f: FuncDecl): boolean => {
  const s = stageOf(f);
  return s === 'vertex' || s === 'fragment';
};

export function stageScope(
  m: ModuleDecl,
  entries: readonly FuncDecl[],
): { fns: Set<string>; bindings: Set<string>; structs: Set<string> } | null {
  if (entries.length === 0) return null;
  if (m.funcs.some((f) => bodyHasRaw(f.body))) return null;

  const { fns, bindings, refs } = reachFrom(m, entries);

  const structs = new Set(refs.structs);
  for (const b of m.bindings) if (bindings.has(b.name)) typeStructNames(b.type, structs);
  for (const c of m.consts) typeStructNames(c.type, structs);
  for (const v of m.vars ?? []) typeStructNames(v.type, structs);
  const structByNameMap = new Map(m.structs.map((s) => [s.name, s]));
  const work = [...structs];
  while (work.length > 0) {
    const s = structByNameMap.get(work.pop()!);
    if (!s) continue;
    const fieldStructs = new Set<string>();
    for (const f of s.fields) typeStructNames(f.type, fieldStructs);
    for (const n of fieldStructs)
      if (!structs.has(n)) {
        structs.add(n);
        work.push(n);
      }
  }

  return { fns, bindings, structs };
}
