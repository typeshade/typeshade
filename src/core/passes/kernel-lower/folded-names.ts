// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { namesVisibleIn } from '../fresh-names.js';

export type FoldedNamer = (tail: 'tail' | 'finish', preferred: string) => string;

export function foldedNamer(
  m: ModuleDecl,
  f: FuncDecl,
  reserved: ReadonlySet<string> = new Set(),
): FoldedNamer {
  const visible = new Set([...namesVisibleIn(m, f), ...reserved]);
  const chosen = { tail: new Set<string>(), finish: new Set<string>() };
  return (which, preferred) => {
    const used = chosen[which];
    let name = preferred;
    for (let n = 1; visible.has(name) || used.has(name); n++) name = `${preferred}_${n}`;
    used.add(name);
    return name;
  };
}
