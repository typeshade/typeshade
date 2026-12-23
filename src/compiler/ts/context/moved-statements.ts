import type { Node } from 'typescript/ast';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { EFFECTFUL_INTRINSICS } from '../../../core/passes/effects.js';
import { eachExpr } from '../../../core/ir/visit.js';
import { asOneUnit, heldForOrder, movedInto, movedTempOf } from '../sequence/moved.js';

export abstract class MovedStatements {
  private hoistable = false;
  private readonly hoisted: Stmt[] = [];
  private readonly chainAliases = new Map<Node, (() => Expr) | undefined>();
  private readonly aliasUndo: (() => void)[] = [];

  abstract defineTemp(prefix: string, type: ShaderType, mutable?: boolean): string;

  keepingIf<R>(lower: () => R, keeps: (value: R) => boolean): R {
    const [mark, aliases] = [this.hoistMark(), this.aliasUndo.length];
    const value = lower();
    if (!keeps(value)) {
      this.takeHoisted(mark);
      while (this.aliasUndo.length > aliases) this.aliasUndo.pop()!();
    }
    return value;
  }

  setChainAlias(node: Node, make: (() => Expr) | undefined): void {
    const before = this.chainAliases.get(node);
    this.chainAliases.set(node, make);
    this.aliasUndo.push(() => this.chainAliases.set(node, before));
  }

  chainAlias(node: Node): (() => Expr) | undefined {
    return this.chainAliases.get(node);
  }

  withoutTrace<R>(lower: () => R): R {
    return this.keepingIf(lower, () => false);
  }

  withHoisting<R>(allowed: boolean, f: () => R): R {
    const saved = this.hoistable;
    this.hoistable = allowed;
    try {
      return f();
    } finally {
      this.hoistable = saved;
    }
  }

  canHoist(): boolean {
    return this.hoistable;
  }

  hoistTemp(prefix: string, init: Expr): Expr {
    const name = this.defineTemp(prefix, init.type);
    this.hoisted.push(movedInto(name, { s: 'let', name, expr: init }));
    return { op: 'varref', type: init.type, name };
  }

  hoistOperand(prefix: string, operand: Expr): Expr {
    const temp = this.hoistTemp(prefix, operand);
    heldForOrder(this.hoisted.at(-1)!);
    return temp;
  }

  runsCode(e: Expr): boolean {
    let found = false;
    eachExpr(e, (x) => {
      if (x.op === 'call' && (x.declRef !== undefined || EFFECTFUL_INTRINSICS.has(x.fn)))
        found = true;
      if (x.op === 'varref' && this.isMoved(x.name)) found = true;
    });
    return found;
  }

  private isMoved(name: string): boolean {
    return this.hoisted.some((s) => movedTempOf(s) === name);
  }

  hoistVar(prefix: string, init: Expr): Expr {
    const name = this.defineTemp(prefix, init.type, true);
    this.hoisted.push(movedInto(name, { s: 'var', name, type: init.type, init }));
    return { op: 'varref', type: init.type, name };
  }

  selectWithSetup(
    cond: Expr,
    ifTrue: Expr,
    ifFalse: Expr,
    yes: readonly Stmt[] = [],
    no: readonly Stmt[] = [],
  ): Expr {
    if (yes.length === 0 && no.length === 0)
      return { op: 'select', type: ifTrue.type, cond, ifTrue, ifFalse };
    const name = this.defineTemp('_opt_branch', ifTrue.type, true);
    const target: Expr = { op: 'varref', type: ifTrue.type, name };
    const branch: Stmt = {
      s: 'if',
      arms: [{ cond, body: asOneUnit(yes, [{ s: 'assign', target, expr: ifTrue }]) }],
      elseBody: asOneUnit(no, [{ s: 'assign', target, expr: ifFalse }]),
    };
    this.hoisted.push(
      movedInto(name, { s: 'var', name, type: ifTrue.type }),
      movedInto(name, branch),
    );
    return target;
  }

  hoistMark(): number {
    return this.hoisted.length;
  }

  takeHoisted(mark: number): Stmt[] {
    return this.hoisted.splice(mark);
  }
}
