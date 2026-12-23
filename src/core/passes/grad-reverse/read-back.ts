import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { fnReads, type FnReads } from '../effects.js';
import { refuse } from '../grad/refusal.js';
import type { Stores } from '../grad/stored-places.js';
import { rootOf } from '../grad/tangent-types.js';
import { eachNode, type Node } from './nodes.js';

export const refusedWrite = (fn: string, name: string, active: boolean) =>
  refuse(
    active
      ? `"${fn}" writes a value that depends on the parameter to "${name}", a module variable or a binding; grad carries a derivative through the variables of a function only`
      : `"${fn}" writes "${name}", a module variable or a binding that reverse mode cannot put back; make the write in a function that you call as a statement outside a loop`,
  );

interface Adjoint {
  readonly name: string;
  readonly of: string;
}

export type AdjointWrites = ReadonlyMap<string, Adjoint>;

interface Names {
  has(name: string): boolean;
}

export class ReadBack {
  private readonly reads: FnReads;
  private readonly funcs: ReadonlyMap<string, FuncDecl>;
  private readonly names = new Set<string>();
  private readonly byAdjoints = new Set<string>();
  private readonly written = new Map<string, Adjoint>();

  constructor(
    m: ModuleDecl,
    private readonly fn: string,
    private readonly custom: Readonly<Record<string, string>>,
    private readonly own: Names,
  ) {
    this.reads = fnReads(m);
    this.funcs = new Map(m.funcs.map((f) => [f.name, f]));
  }

  get adjointWrites(): AdjointWrites {
    return this.written;
  }

  add(e: Expr): void {
    eachExpr(e, (x) => {
      if (x.op === 'varref' && !this.own.has(x.name)) this.names.add(x.name);
      if (x.op !== 'call') return;
      for (const name of this.reads.get(x.fn) ?? []) this.names.add(name);
      this.addAdjointsOf(x.fn, new Set());
    });
  }

  private addAdjointsOf(fn: string, seen: Set<string>): void {
    if (seen.has(fn)) return;
    seen.add(fn);
    const adjoint = this.custom[fn];
    if (adjoint !== undefined) {
      for (const name of this.reads.get(adjoint) ?? []) this.byAdjoints.add(name);
      return;
    }
    const visit = (s: Stmt): void =>
      eachStmtExpr(
        s,
        (e) =>
          eachExpr(e, (x) => {
            if (x.op === 'call') this.addAdjointsOf(x.fn, seen);
          }),
        visit,
      );
    this.funcs.get(fn)?.body.forEach(visit);
  }

  addAdjointCall(adjoint: Adjoint, { beyond }: Stores, below: AdjointWrites | undefined): void {
    for (const name of beyond) this.written.set(name, adjoint);
    for (const [name, deeper] of below ?? []) this.written.set(name, deeper);
  }

  refuseAdjointWrites(): void {
    for (const [name, adjoint] of this.written)
      if (this.names.has(name))
        throw refuse(
          `"${adjoint.name}", the adjoint opts.custom gives "${adjoint.of}", writes "${name}", which the backward sweep of "${this.fn}" reads; let the adjoint write a binding that "${this.fn}" does not read`,
        );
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
    const later = beyond.find((n) => this.byAdjoints.has(n));
    if (later !== undefined)
      throw refuse(
        `"${this.fn}" calls "${calls[0]}", which writes "${later}", after a call whose adjoint in opts.custom reads "${later}"; the backward sweep would read the later value, so pass that value to the function as an argument, which its adjoint takes too`,
      );
  }
}
