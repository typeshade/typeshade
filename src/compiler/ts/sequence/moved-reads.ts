import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { movedTempOf, runningBefore, runsFirst } from './moved.js';

export class MovedReads {
  private readonly statements = new Map<string, Stmt[]>();

  constructor(body: readonly Stmt[]) {
    const visit = (s: Stmt): void => {
      const name = movedTempOf(s);
      if (name !== undefined) this.statements.set(name, [...(this.statements.get(name) ?? []), s]);
      eachStmtExpr(s, () => {}, visit);
    };
    body.forEach(visit);
  }

  keptBy(replacement: Expr, replaced: Expr): Expr {
    const names = new Set<string>();
    if (this.statements.size > 0) this.readsOf(replaced, names);
    return runningBefore(replacement, [...names]);
  }

  private readsOf(e: Expr, out: Set<string>): void {
    eachExpr(e, (x) => {
      for (const name of runsFirst(x)) this.add(name, out);
      if (x.op === 'varref') this.add(x.name, out);
    });
  }

  private add(name: string, out: Set<string>): void {
    const statements = this.statements.get(name);
    if (statements === undefined || out.has(name)) return;
    const before = new Set(out).add(name);
    for (const s of statements)
      eachStmtExpr(
        s,
        (e) => this.readsOf(e, before),
        () => {},
      );
    before.delete(name);
    for (const other of before) out.add(other);
    out.add(name);
  }
}
