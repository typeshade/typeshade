import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../../core/ir/visit.js';
import { addPlaces, chainOf, isPresenceTest, within, type Place, type Step } from './place.js';

type Call = Expr & { op: 'call' };

const WHOLE: readonly (readonly Step[])[] = [[]];

export class ParameterReads {
  private readonly reads = new Map<string, Map<string, Place>>();

  constructor(
    funcs: readonly FuncDecl[],
    private readonly byName: ReadonlyMap<string, FuncDecl>,
  ) {
    for (const f of funcs) this.reads.set(f.name, new Map());
    let grew = true;
    while (grew) {
      grew = false;
      for (const f of funcs) {
        const found: Place[] = [];
        const visit = (s: Stmt): void => eachStmtExpr(s, (e) => this.collect(e, f, found), visit);
        for (const s of f.body as readonly Stmt[]) visit(s);
        if (addPlaces(this.reads.get(f.name)!, found)) grew = true;
      }
    }
  }

  of(call: Call, argument: number): readonly (readonly Step[])[] {
    const param = this.byName.get(call.fn)?.params[argument];
    if (param === undefined || param.mode === 'inout') return WHOLE;
    return [...this.reads.get(call.fn)!.values()]
      .filter((read) => read.root === argument)
      .map((read) => read.steps);
  }

  private collect(e: Expr, f: FuncDecl, found: Place[]): void {
    const { root, steps, indexes } = chainOf(e);
    for (const i of indexes) this.collect(i, f, found);
    if (root.op === 'param' || root.op === 'varref') {
      const param = f.params.findIndex((p) => p.name === root.name);
      if (param >= 0 && !isPresenceTest(e)) {
        found.push(within({ root: param, steps: [] }, steps));
      }
      return;
    }
    if (root.op === 'call') {
      root.args.forEach((argument, i) => {
        const place = chainOf(argument);
        const param = f.params.findIndex((p) => 'name' in place.root && p.name === place.root.name);
        if (param < 0) {
          this.collect(argument, f, found);
          return;
        }
        for (const at of place.indexes) this.collect(at, f, found);
        for (const read of this.of(root, i)) {
          found.push(within({ root: param, steps: [] }, [...place.steps, ...read]));
        }
      });
      return;
    }
    mapChildren(root, (child) => {
      this.collect(child, f, found);
      return child;
    });
  }
}
