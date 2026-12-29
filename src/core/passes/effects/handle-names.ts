import type { ModuleDecl, ShaderType, Stmt } from '../../ir/index.js';
import { eachStmtExpr } from '../../ir/visit.js';
import { holdsHandle, isMemoryName, structsWithHandles } from '../caller-memory.js';

const isWritten = (t: ShaderType): boolean =>
  t.kind === 'storage-texture' || t.kind === 'collection';

export function handleNames(m: ModuleDecl): ReadonlySet<string> | undefined {
  const holders = structsWithHandles(m.structs);
  const holds = (t: ShaderType): boolean => isMemoryName(t) || holdsHandle(t, holders);
  const params = m.funcs.flatMap((f) => f.params);
  if (![...m.bindings, ...params].some((x) => isWritten(x.type))) return undefined;
  const names = new Set<string>();
  let hasOtherNames = m.funcs.some((f) => holds(f.ret));
  const add = (name: string, type: ShaderType, isOtherName: boolean): void => {
    if (!holds(type)) return;
    names.add(name);
    hasOtherNames ||= isOtherName;
  };
  const declared = (s: Stmt): void => {
    if (s.s === 'let') add(s.name, s.expr.type, true);
    if (s.s === 'var') add(s.name, s.type, true);
    eachStmtExpr(s, () => {}, declared);
  };
  for (const b of m.bindings) add(b.name, b.type, false);
  for (const p of params) add(p.name, p.type, !isMemoryName(p.type));
  for (const f of m.funcs) f.body.forEach(declared);
  return hasOtherNames ? names : undefined;
}
