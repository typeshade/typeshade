// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { namesVisibleIn } from '../fresh-names.js';

export type FoldedNamer = (tail: 'tail' | 'finish', preferred: string) => string;

export function foldedNamer(m: ModuleDecl, f: FuncDecl): FoldedNamer {
  const visible = namesVisibleIn(m, f);
  const chosen = { tail: new Set<string>(), finish: new Set<string>() };
  return (which, preferred) => {
    const used = chosen[which];
    let name = preferred;
    for (let n = 1; visible.has(name) || used.has(name); n++) name = `${preferred}_${n}`;
    used.add(name);
    return name;
  };
}

export function collectionRefusal(
  p: { name: string; type: ShaderType },
  rest: string,
): { readonly noGpu: string } {
  const kind = p.type.kind === 'collection' && p.type.value === undefined ? 'Set' : 'Map';
  return { noGpu: `it takes the ${kind} "${p.name}"${rest}` };
}
