import type { StructDecl, FuncDecl } from '../../ir/index.js';
import { collectFnRefs, emptyRefSet } from '../../ir/collect-refs.js';
import { bodyHasRaw } from '../../passes/opt/dce.js';

export function topoSortStructs(structs: readonly StructDecl[]): StructDecl[] {
  const byName = new Map(structs.map((s) => [s.name, s]));
  const out: StructDecl[] = [];
  const done = new Set<string>();
  const visit = (s: StructDecl): void => {
    if (done.has(s.name)) return;
    done.add(s.name);
    for (const f of s.fields) {
      const t = f.type.kind === 'array' ? f.type.elem : f.type;
      if (t.kind === 'struct') {
        const dep = byName.get(t.name);
        if (dep) visit(dep);
      }
    }
    out.push(s);
  };
  for (const s of structs) visit(s);
  return out;
}

export function topoSortFuncs(
  funcs: readonly FuncDecl[],
): { ordered: FuncDecl[]; needsProto: Set<string> } | null {
  if (funcs.some((f) => bodyHasRaw(f.body))) return null;

  const byName = new Map(funcs.map((f) => [f.name, f]));
  const callees = new Map<string, string[]>();
  for (const f of funcs) {
    const refs = emptyRefSet();
    collectFnRefs(f, refs);
    callees.set(
      f.name,
      [...refs.calls].filter((n) => n !== f.name && byName.has(n)),
    );
  }

  const ordered: FuncDecl[] = [];
  const needsProto = new Set<string>();
  const done = new Set<string>();
  const onStack = new Set<string>();
  const visit = (f: FuncDecl): void => {
    if (done.has(f.name)) return;
    if (onStack.has(f.name)) {
      needsProto.add(f.name);
      return;
    }
    onStack.add(f.name);
    for (const n of callees.get(f.name) ?? []) {
      const dep = byName.get(n);
      if (dep) visit(dep);
    }
    onStack.delete(f.name);
    done.add(f.name);
    ordered.push(f);
  };
  for (const f of funcs) visit(f);
  return { ordered, needsProto };
}
