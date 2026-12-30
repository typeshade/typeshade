import type { Expr } from '../../../core/ir/nodes.js';
import { eachExpr } from '../../../core/ir/visit.js';
import { runsSeenCode, type Fn } from './writes.js';

function holds(e: Expr, part: Expr): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (x === part) found = true;
  });
  return found;
}

export class SeenOrder {
  private readonly kept = new Set<string>();
  private readonly back = new Map<string, Expr>();
  private readonly overtaken = new Set<string>();

  constructor(private readonly fn: Fn) {}

  keeps(name: string): boolean {
    return this.kept.has(name);
  }

  goesBack(name: string, value: Expr): void {
    if (runsSeenCode(value, this.fn)) this.back.set(name, value);
  }

  staysAhead(values: readonly Expr[]): void {
    if (!values.some((e) => runsSeenCode(e, this.fn))) return;
    for (const [name, value] of this.back)
      if (!values.some((e) => holds(e, value))) this.overtaken.add(name);
  }

  isBroken(): boolean {
    const isBroken = this.overtaken.size > 0;
    for (const name of this.overtaken) this.kept.add(name);
    this.back.clear();
    this.overtaken.clear();
    return isBroken;
  }
}
