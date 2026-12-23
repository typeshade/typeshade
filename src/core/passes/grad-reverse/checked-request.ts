import type { FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { refuse, shown } from '../grad/refusal.js';
import { isDiffType } from '../grad/tangent-types.js';

export function checkedRequest(
  m: ModuleDecl,
  fn: string,
  wrt: readonly string[],
  checkpoints: number,
): FuncDecl {
  if (!Number.isInteger(checkpoints) || checkpoints < 1 || checkpoints > 4096)
    throw refuse(
      `opts.checkpoints is ${checkpoints}; pass a whole number of checkpoint slots from 1 to 4096`,
    );
  const f = m.funcs.find((g) => g.name === fn);
  if (f === undefined) throw refuse(`no function "${fn}" in the module`);
  if (!isDiffType(f.ret))
    throw refuse(
      `"${fn}" returns ${shown(f.ret)}; grad differentiates a function that returns f32, an f32 vector or an f32 matrix`,
    );
  if (wrt.length === 0) throw refuse(`reverse mode needs at least one name in wrt`);
  const seen = new Set<string>();
  for (const w of wrt) {
    if (seen.has(w)) throw refuse(`"${w}" appears twice in wrt`);
    seen.add(w);
    const p = f.params.find((q) => q.name === w);
    if (p === undefined)
      throw refuse(
        `"${fn}" has no parameter "${w}"; it takes ${f.params.map((q) => q.name).join(', ') || 'none'}`,
      );
    if (!isDiffType(p.type))
      throw refuse(
        `"${w}" of "${fn}" is ${shown(p.type)}; grad differentiates with respect to an f32, an f32 vector or an f32 matrix`,
      );
    if (p.mode !== undefined)
      throw refuse(`"${fn}" takes "${w}" by reference, which grad cannot differentiate through`);
  }
  return f;
}
