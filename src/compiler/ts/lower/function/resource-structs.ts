import type { BindingDecl, ModuleVarDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';

export function resourceStructsOf(
  bindings: readonly BindingDecl[],
  vars: readonly ModuleVarDecl[],
): Set<string> {
  const out = new Set<string>();
  const see = (t: ShaderType): void => {
    if (t.kind === 'struct') out.add(t.name);
    else if (t.kind === 'array') see(t.elem);
  };
  for (const b of bindings) see(b.type);
  for (const v of vars) see(v.type);
  return out;
}
