import type { Expr, ModuleDecl } from '../../ir/nodes.js';
import { eachExpr } from '../../ir/visit.js';
import { fnReads, type FnReads } from '../effects.js';
import { refuse } from '../grad/refusal.js';
import type { Stores } from '../grad/stored-places.js';
import { rootOf } from '../grad/tangent-types.js';
import { eachNode, type Node } from './nodes.js';

export const cannotPutBack = (fn: string, name: string): string =>
  `"${fn}" writes "${name}", a module variable or a binding that reverse mode cannot put back; make the write in a function that you call as a statement outside a loop`;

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

  addIteration(body: readonly Node[], adjoints: ReadonlyMap<string, string>): void {
    let swept = false;
    eachNode(body, (n) => {
      if (n.k === 'assign' && adjoints.has(rootOf(n.target)!)) swept = true;
    });
    if (!swept) return;
    eachNode(body, (n) => {
      if (n.k === 'assign' || n.k === 'call') this.add(n.expr);
      if (n.k === 'assign') this.add(n.target);
      if (n.k === 'if') for (const a of n.arms) this.add(a.cond);
      if (n.k === 'switch') this.add(n.scrut);
      if (n.k === 'loop') this.add(n.cond);
    });
  }

  refuseWrite({ calls, beyond }: Stores): void {
    const name = beyond.find((n) => this.names.has(n));
    if (name !== undefined)
      throw refuse(
        `"${this.fn}" reads "${name}" and then calls "${calls[0]}", which writes it; reverse mode reads the first value again in its backward sweep, so read "${name}" into a variable of its own first, and before a loop that uses it`,
      );
  }
}
