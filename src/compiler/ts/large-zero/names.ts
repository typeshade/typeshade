import type { FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';

export function namesOf(f: FuncDecl): Set<string> {
  const names = new Set<string>(f.params.map((p) => p.name));
  const stmt = (s: Stmt): void => {
    if (s.s === 'let' || s.s === 'var') names.add(s.name);
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if ('name' in x) names.add(x.name);
        }),
      stmt,
    );
  };
  f.body.forEach(stmt);
  return names;
}

const LETTERS = 'zyxwvutsrqponmlkjihgfedcba';

export class FreshNames {
  private next = 0;
  constructor(private readonly taken: ReadonlySet<string>) {}

  make(): string {
    for (;;) {
      const at = this.next++;
      const name = at < LETTERS.length ? LETTERS[at]! : `${LETTERS[at % LETTERS.length]!}${at}`;
      if (!this.taken.has(name)) return name;
    }
  }
}

export function holdsRaw(f: FuncDecl): boolean {
  let found = false;
  const stmt = (s: Stmt): void => {
    if (s.s === 'raw') found = true;
    eachStmtExpr(s, () => undefined, stmt);
  };
  f.body.forEach(stmt);
  return found;
}
