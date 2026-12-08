// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { ModuleDecl } from '../ir/index.js';

export function moduleIdentifiers(m: ModuleDecl): Set<string> {
  const taken = new Set<string>();
  const seen = new WeakSet<object>();
  const names = (value: unknown): void => {
    if (typeof value === 'string') {
      for (const word of value.matchAll(/[A-Za-z_][A-Za-z_0-9]*/g)) taken.add(word[0]);
    } else if (value !== null && typeof value === 'object' && !seen.has(value)) {
      seen.add(value);
      for (const child of Object.values(value)) names(child);
    }
  };
  names(m);
  return taken;
}
