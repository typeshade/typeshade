import type { Expr, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { localsWrittenIn } from '../../../core/passes/opt/expr-utils/roots.js';
import { holdsCallThat, type Holds } from './reached.js';

const isNumber = (e: Expr | undefined): boolean => e?.op === 'lit';

function stepOf(s: Stmt, counter: string): Expr | undefined {
  if (s.s === 'assignOp') return s.bop === '+' || s.bop === '-' ? s.expr : undefined;
  if (s.s !== 'assign' || s.expr.op !== 'binop') return undefined;
  const { bop, a, b } = s.expr;
  const adds = (bop === '+' || bop === '-') && a.op === 'varref' && a.name === counter;
  return adds ? b : undefined;
}

function mayNotEnd(s: Stmt): boolean {
  if (s.s !== 'for') return false;
  const { init, cond, update, body } = s;
  if (init.s !== 'var' || !isNumber(init.init) || cond.op !== 'compare') return true;
  const isCounted =
    cond.a.op === 'varref' &&
    cond.a.name === init.name &&
    isNumber(cond.b) &&
    isNumber(stepOf(update, init.name)) &&
    !localsWrittenIn(body).has(init.name);
  return !isCounted;
}

export const opensLoopsIn = (m: ModuleDecl): Holds => holdsCallThat(m, () => false, mayNotEnd);
