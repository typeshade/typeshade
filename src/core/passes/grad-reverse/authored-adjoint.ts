import type { FuncDecl, StructDecl } from '../../ir/nodes.js';
import { typeKey } from '../../ir/types.js';
import { refuse, shown } from '../grad/refusal.js';
import type { Stores } from '../grad/stored-places.js';
import { isDiffType } from '../grad/tangent-types.js';

export function authored(
  structs: ReadonlyMap<string, StructDecl>,
  g: FuncDecl,
  adj: FuncDecl,
): { name: string; struct: StructDecl } {
  const bad = (why: string) =>
    refuse(`"${adj.name}", the adjoint opts.custom gives "${g.name}", ${why}`);
  const n = g.params.length;
  if (adj.params.length !== n + 1)
    throw bad(
      `takes ${adj.params.length} parameters; it takes the ${n} of "${g.name}" and then dy`,
    );
  g.params.forEach((p, i) => {
    if (typeKey(adj.params[i]!.type) !== typeKey(p.type))
      throw bad(`takes ${shown(adj.params[i]!.type)} where "${g.name}" takes ${shown(p.type)}`);
  });
  if (typeKey(adj.params[n]!.type) !== typeKey(g.ret))
    throw bad(
      `takes dy as ${shown(adj.params[n]!.type)}; it is ${shown(g.ret)}, the result of "${g.name}"`,
    );
  const st = adj.ret.kind === 'struct' ? structs.get(adj.ret.name) : undefined;
  if (st === undefined) throw bad(`returns ${shown(adj.ret)}; it returns a struct of adjoints`);
  for (const p of g.params) {
    if (!isDiffType(p.type) || p.mode !== undefined) continue;
    const fl = st.fields.find((f) => f.name === p.name);
    if (fl === undefined || typeKey(fl.type) !== typeKey(p.type))
      throw bad(`returns ${st.name}, which has no field "${p.name}" of type ${shown(p.type)}`);
  }
  return { name: adj.name, struct: st };
}

export function refuseUnrestored(adjoint: string, of: string, { beyond }: Stores): void {
  if (beyond.length > 0)
    throw refuse(
      `"${adjoint}", the adjoint opts.custom gives "${of}", writes "${beyond[0]}", which reverse mode cannot put back; an adjoint returns its values and writes no binding`,
    );
}
