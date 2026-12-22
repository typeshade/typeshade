import type { Expr, FuncDecl, Stmt } from '../../ir/nodes.js';
import { eachExpr } from '../../ir/visit.js';
import { fnWrites } from '../effects.js';
import { collectMutatedRoots, rootName } from '../opt/expr-utils.js';
import { SUBGROUP_INTRINSICS } from '../../intrinsics.js';
import { planOf } from './plan.js';
import type { Call, ModuleFacts } from './types.js';
import { walkExprs } from './walk.js';

const isPlaceDependent = (c: Call): boolean =>
  planOf(c) !== undefined ||
  SUBGROUP_INTRINSICS.has(c.fn) ||
  c.args.some((a) => a.type.kind === 'storage-texture');

export class EarlyValues {
  readonly byDeclaration = new Map<Stmt, Expr>();
  private readonly equalToCopy = new Set<string>();
  private readonly reassigned = new Set<string>();
  private readonly placeDependentFunctions = new Map<string, boolean>();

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
    if (this.dependsOnThePlace(value) || !this.readsTheSameValues(value, copies)) return;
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

  private dependsOnThePlace(value: Expr): boolean {
    let depends = false;
    eachExpr(value, (x) => {
      if (x.op !== 'call' || depends) return;
      depends = isPlaceDependent(x) || this.functionDependsOnThePlace(x.fn);
    });
    return depends;
  }

  private functionDependsOnThePlace(name: string): boolean {
    const known = this.placeDependentFunctions.get(name);
    if (known !== undefined) return known;
    this.placeDependentFunctions.set(name, false);
    let depends = false;
    walkExprs(this.facts.byName.get(name)?.body ?? [], (x) => {
      if (x.op === 'call' && !depends)
        depends = isPlaceDependent(x) || this.functionDependsOnThePlace(x.fn);
    });
    this.placeDependentFunctions.set(name, depends);
    return depends;
  }
}
