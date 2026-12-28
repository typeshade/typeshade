import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { foldConstNumber } from './fold-const.js';
import { isInduct } from './exit-compare.js';

export type Step =
  | { readonly op: 'add'; readonly by: number }
  | { readonly op: 'mul'; readonly by: number }
  | { readonly op: 'div'; readonly by: number };

export interface StepOperand {
  readonly bop: '+' | '-' | '*' | '/';
  readonly by: Expr;
}

export function stepOperand(update: Stmt, name: string): StepOperand | undefined {
  if (update.s === 'assignOp') {
    const { bop } = update;
    const steps = bop === '+' || bop === '-' || bop === '*' || bop === '/';
    return steps && isInduct(update.target, name) ? { bop, by: update.expr } : undefined;
  }
  if (update.s !== 'assign' || !isInduct(update.target, name) || update.expr.op !== 'binop') {
    return undefined;
  }
  const { bop, a, b } = update.expr;
  if ((bop === '+' || bop === '-') && isInduct(a, name)) return { bop, by: b };
  return bop === '+' && isInduct(b, name) ? { bop, by: a } : undefined;
}

export function readStep(update: Stmt, name: string, scope: LoweringScope): Step | undefined {
  const operand = stepOperand(update, name);
  const by = operand && foldConstNumber(operand.by, scope);
  return operand === undefined || by === undefined ? undefined : stepBy(operand.bop, by);
}

export function stepBy(bop: StepOperand['bop'], by: number): Step {
  switch (bop) {
    case '+':
      return { op: 'add', by };
    case '-':
      return { op: 'add', by: -by };
    case '*':
      return { op: 'mul', by };
    case '/':
      return { op: 'div', by };
  }
}

export function stepText(name: string, step: Step): string {
  if (step.op === 'add')
    return step.by < 0 || Object.is(step.by, -0)
      ? `${name} -= ${-step.by}`
      : `${name} += ${step.by}`;
  return `${name} ${step.op === 'mul' ? '*' : '/'}= ${step.by}`;
}

export function forUpdateRefusal(shown: string): string {
  return `for-update must be ${shown}++ / ${shown} += <const>, or ${shown} *= / /= <const>.`;
}

export function stalls(step: Step): string | undefined {
  if (step.op === 'add') return step.by === 0 ? 'a step of 0 leaves it where it is.' : undefined;
  if (step.by === 1) return 'multiplying or dividing by 1 leaves it where it is.';
  if (step.by === 0) {
    return step.op === 'mul' ? 'multiplying by 0 pins it at 0.' : 'dividing by 0 cannot move it.';
  }
  return undefined;
}
