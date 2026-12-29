import type { Expr, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { fnReads, type FnReads } from '../effects.js';
import { refuse } from '../grad/refusal.js';
import type { Stores } from '../grad/stored-places.js';
import { rootOf } from '../grad/tangent-types.js';
import type { AdjointDependence } from './adjoint-dependence.js';
import { Later } from './later-writes.js';
import { eachNode, type Node } from './nodes.js';

export const refusedWrite = (fn: string, name: string, active: boolean) =>
  refuse(
    active
      ? `"${fn}" writes a value that depends on the parameter to "${name}", a module variable or a binding; grad carries a derivative through the variables of a function only`
      : `"${fn}" writes "${name}", a module variable or a binding that reverse mode cannot put back; make the write in a function that you call as a statement outside a loop`,
  );

export interface Adjoint {
  readonly name: string;
  readonly of: string;
}

export type AdjointWrites = ReadonlyMap<string, Adjoint>;

interface OwnNames {
  has(name: string): boolean;
}

export class ReadBack {
  private readonly reads: FnReads;
  private readonly backward = new Map<Node, readonly Stmt[]>();
  private readonly adjoints = new Map<string, { of: string; writes: AdjointWrites }>();

  constructor(
    m: ModuleDecl,
    private readonly fn: string,
    private readonly own: OwnNames,
    private readonly dependence: AdjointDependence,
  ) {
    this.reads = fnReads(m);
  }

  get adjointWrites(): AdjointWrites {
    return new Map([...this.adjoints.values()].flatMap(({ writes }) => [...writes]));
  }

  record(n: Node, backward: readonly Stmt[]): void {
    this.backward.set(n, backward);
  }

  addAdjointCall(adjoint: Adjoint, { beyond }: Stores, below: AdjointWrites | undefined): void {
    const writes = new Map([...beyond.map((n) => [n, adjoint] as const), ...(below ?? [])]);
    this.adjoints.set(adjoint.name, { of: adjoint.of, writes });
  }

  refuseChangedReads(nodes: readonly Node[], swept: ReadonlyMap<string, string>): void {
    this.sweepBack(nodes, new Later(this.fn), swept);
  }

  private sweepBack(
    nodes: readonly Node[],
    after: Later,
    swept: ReadonlyMap<string, string>,
  ): Later {
    let later = after;
    for (const n of [...nodes].reverse()) {
      if (n.k === 'if' || n.k === 'switch') {
        const bodies = n.k === 'if' ? n.arms.map((a) => a.body) : n.cases.map((c) => c.body);
        const rest = n.k === 'if' ? n.elseBody : n.defaultBody;
        const every = [...bodies, ...(rest === undefined ? [] : [rest])];
        const ends = every.map((body) => this.sweepBack(body, later.copy(), swept));
        later = ends.reduce((all, end) => all.join(end), later.copy());
      } else if (n.k === 'loop') {
        this.addWritesOf(n.body, later);
        this.refuseReplay(n.body, later, swept);
        later.join(this.sweepBack(n.body, later.copy(), swept));
      } else if (n.k !== 'stmt') {
        if (n.stores !== undefined) later.addCall(n.stores);
        this.run(this.backward.get(n) ?? [], later);
      }
    }
    return later;
  }

  private addWritesOf(nodes: readonly Node[], into: Later): void {
    const visit = (s: Stmt): void =>
      eachStmtExpr(s, (e) => eachExpr(e, (x) => this.addAdjointWrites(x, into)), visit);
    eachNode(nodes, (n) => {
      if (n.k === 'assign' || n.k === 'call') {
        if (n.stores !== undefined) into.addCall(n.stores);
        this.backward.get(n)?.forEach(visit);
      }
    });
  }

  private addAdjointWrites(x: Expr, into: Later): void {
    const adjoint = x.op === 'call' ? this.adjoints.get(x.fn) : undefined;
    if (adjoint !== undefined) into.addAdjoint(adjoint.writes);
  }

  private refuseReplay(
    body: readonly Node[],
    later: Later,
    swept: ReadonlyMap<string, string>,
  ): void {
    let runsAgain = false;
    eachNode(body, (n) => {
      if (n.k === 'assign' && swept.has(rootOf(n.target)!)) runsAgain = true;
    });
    if (!runsAgain) return;
    eachNode(body, (n) => {
      if (n.k === 'assign' || n.k === 'call') this.readsOwn(n.expr, later);
      if (n.k === 'assign') this.readsOwn(n.target, later);
      if (n.k === 'if') for (const a of n.arms) this.readsOwn(a.cond, later);
      if (n.k === 'switch') this.readsOwn(n.scrut, later);
      if (n.k === 'loop') this.readsOwn(n.cond, later);
    });
  }

  private readsOwn(e: Expr, later: Later): void {
    eachExpr(e, (x) => {
      if (x.op === 'varref' && !this.own.has(x.name)) later.refuseRead(x.name);
      if (x.op !== 'call') return;
      const adjoint = this.adjoints.get(x.fn);
      if (adjoint === undefined)
        for (const name of this.reads.get(x.fn) ?? []) later.refuseRead(name);
      else this.readsOfAdjoint(x.fn, adjoint.of, later);
    });
  }

  private readsOfAdjoint(name: string, of: string, later: Later): void {
    const { returned, stored } = this.dependence.of(name);
    const byFunction = this.reads.get(of);
    for (const read of returned)
      if (byFunction?.has(read) === true) later.refuseRead(read);
      else later.refuseReadOfAdjoint(read, of);
    for (const read of stored) later.refuseStoreOfAdjoint(read);
  }

  private run(body: readonly Stmt[], later: Later): Later {
    for (const s of body) {
      const inside: Stmt[] = [];
      const exprs: Expr[] = [];
      eachStmtExpr(
        s,
        (e) => exprs.push(e),
        (b) => inside.push(b),
      );
      for (const e of exprs) this.readsOwn(e, later);
      for (const e of exprs) eachExpr(e, (x) => this.addAdjointWrites(x, later));
      if (s.s === 'if') {
        const bodies = [...s.arms.map((a) => a.body), s.elseBody ?? []];
        for (const end of bodies.map((b) => this.run(b, later.copy()))) later.join(end);
      } else if (s.s === 'switch') {
        const bodies = [...s.cases.map((c) => c.body), s.defaultBody ?? []];
        for (const end of bodies.map((b) => this.run(b, later.copy()))) later.join(end);
      } else if (inside.length > 0) this.run(inside, later);
    }
    return later;
  }
}
