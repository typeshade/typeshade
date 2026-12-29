import type { Expr, ModuleDecl } from '../../ir/nodes.js';
import { runsAhead } from '../hoist-in-place/runs-ahead.js';
import { choosesArmLate, type HostCallers } from '../host-calls.js';
import { holdsMatchStatement } from '../match-lower.js';
import { conditionalRules, type ConditionalRules } from '../select-composite.js';
import { pickedBySelect } from './flow.js';
import type { Via } from './types.js';

export interface ExprBranch {
  readonly test: Expr;
  readonly arms: readonly Expr[];
  readonly via: Via;
}

export class ExprBranches {
  private rules: ConditionalRules | undefined;

  constructor(
    private readonly module: ModuleDecl,
    private readonly callers: HostCallers,
  ) {}

  private conditionals(): ConditionalRules {
    return (this.rules ??= conditionalRules(this.module));
  }

  takesSlot(e: Expr): boolean {
    if (e.op === 'matchExpr') return true;
    return e.op === 'select' && holdsMatchStatement(this.conditionals())(e);
  }

  runsAheadOfSwitch(branch: ExprBranch, arm: Expr): boolean {
    return branch.via === 'dispatch' && runsAhead(arm, this.conditionals(), false);
  }

  of(e: Expr): ExprBranch | undefined {
    switch (e.op) {
      case 'logical':
        return { test: e.a, arms: [e.b], via: 'short-circuit' };
      case 'select':
        return e.cond.type.kind === 'scalar' &&
          (!pickedBySelect(e.type) ||
            choosesArmLate(e, this.callers) ||
            this.takesSlot(e) ||
            this.conditionals().keepsAnEffect(e))
          ? { test: e.cond, arms: [e.ifTrue, e.ifFalse], via: 'conditional' }
          : undefined;
      case 'matchExpr':
        return {
          test: e.scrutinee,
          arms: [...e.cases.map(([, arm]) => arm), e.default],
          via: 'dispatch',
        };
      default:
        return undefined;
    }
  }
}
