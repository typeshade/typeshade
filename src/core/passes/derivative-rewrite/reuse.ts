import type { Expr, FuncDecl, Stmt } from '../../ir/nodes.js';
import { eachExpr } from '../../ir/visit.js';
import { fnWrites } from '../effects.js';
import { collectMutatedRoots, rootName } from '../opt/expr-utils.js';
import { planOf } from './plan.js';
import type { ModuleFacts } from './types.js';
import { walkExprs } from './walk.js';
import { isBuiltinCall } from '../../builtin-ids.js';

export class EarlyValues {
  readonly byDeclaration = new Map<Stmt, Expr>();
  private readonly equalToCopy = new Set<string>();
  private readonly reassigned = new Set<string>();
  private readonly derivingFunctions = new Map<string, boolean>();

  constructor(
    private readonly facts: ModuleFacts,
    fn: FuncDecl,
  ) {
    collectMutatedRoots(fn.body, this.reassigned, fnWrites(facts.m));
  }

  record(s: Stmt, copies: ReadonlyMap<string, Expr>): void {
    if (s.s !== 'let' && s.s !== 'var') return;
    const value = s.s === 'let' ? s.expr : s.init;
    const copy = copies.get(s.name);
    if (value === undefined || copy === undefined || this.reassigned.has(s.name)) return;
    if (this.addsWorkWhereTrimmed(value) || !this.readsTheSameValues(value, copies)) return;
    this.equalToCopy.add(s.name);
    this.byDeclaration.set(s, copy);
  }

  private readsTheSameValues(value: Expr, copies: ReadonlyMap<string, Expr>): boolean {
    let same = true;
    eachExpr(value, (x) => {
      const name = rootName(x);
      if (name === undefined) return;
      if (this.reassigned.has(name)) same = false;
      if (copies.has(name) && !this.equalToCopy.has(name)) same = false;
    });
    return same;
  }

  private addsWorkWhereTrimmed(value: Expr): boolean {
    let whole = value;
    while (whole.op === 'member') whole = whole.base;
    const isOneRead = whole.op === 'call' && planOf(whole) !== undefined;
    let adds = false;
    eachExpr(value, (x) => {
      if (x.op !== 'call' || adds) return;
      const plan = planOf(x);
      const samples = plan !== undefined && plan.kind !== 'derivative';
      adds = (samples && !isOneRead) || this.reachesADerivative(x);
    });
    return adds;
  }

  private reachesADerivative(call: Expr & { op: 'call' }): boolean {
    return !isBuiltinCall(call) && this.functionTakesADerivative(call.fn);
  }

  private functionTakesADerivative(name: string): boolean {
    const known = this.derivingFunctions.get(name);
    if (known !== undefined) return known;
    this.derivingFunctions.set(name, false);
    let takes = false;
    walkExprs(this.facts.byName.get(name)?.body ?? [], (x) => {
      if (x.op === 'call' && !takes) takes = planOf(x) !== undefined || this.reachesADerivative(x);
    });
    this.derivingFunctions.set(name, takes);
    return takes;
  }
}
