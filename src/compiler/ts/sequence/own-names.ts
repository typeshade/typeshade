import type { FuncDecl, ModuleDecl } from '../../../core/ir/nodes.js';
import { collectLocals } from '../../../core/passes/opt/expr-utils.js';

export function namesOfItsOwn(f: FuncDecl, m: ModuleDecl): ReadonlySet<string> {
  const names = new Set(f.params.filter((p) => p.mode !== 'inout').map((p) => p.name));
  collectLocals(f.body, names);
  for (const shared of [...m.bindings, ...(m.vars ?? [])]) names.delete(shared.name);
  return names;
}
