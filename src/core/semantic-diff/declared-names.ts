import type { Stmt } from '../ir/index.js';

export function declaredNames(body: readonly Stmt[], acc: Set<string>): void {
  for (const s of body) {
    if (s.s === 'let' || s.s === 'var') acc.add(s.name);
    else if (s.s === 'if') {
      for (const a of s.arms) declaredNames(a.body, acc);
      if (s.elseBody) declaredNames(s.elseBody, acc);
    } else if (s.s === 'for') {
      declaredNames([s.init], acc);
      declaredNames(s.body, acc);
    } else if (s.s === 'switch') {
      for (const c of s.cases) declaredNames(c.body, acc);
      if (s.defaultBody) declaredNames(s.defaultBody, acc);
    }
  }
}
