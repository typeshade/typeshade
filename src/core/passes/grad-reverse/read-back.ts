import type { Expr, ModuleDecl } from '../../ir/nodes.js';
import { eachExpr } from '../../ir/visit.js';
import { fnReads, type FnReads } from '../effects.js';
import { refuse } from '../grad/refusal.js';
import type { Stores } from '../grad/stored-places.js';

export class ReadBack {
  private readonly reads: FnReads;
  private readonly names = new Set<string>();

  constructor(
    m: ModuleDecl,
    private readonly fn: string,
  ) {
    this.reads = fnReads(m);
  }

  add(e: Expr): void {
    eachExpr(e, (x) => {
      if (x.op === 'varref') this.names.add(x.name);
      else if (x.op === 'call') for (const name of this.reads.get(x.fn) ?? []) this.names.add(name);
    });
  }

  refuseWrite({ calls, beyond }: Stores): void {
    const name = beyond.find((n) => this.names.has(n));
    if (name !== undefined)
      throw refuse(
        `"${this.fn}" reads "${name}" and then calls "${calls[0]}", which writes it; reverse mode reads the first value again in its backward sweep, so call "${calls[0]}" before that value is read`,
      );
  }
}
