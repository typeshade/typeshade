import type { Expr, Stmt } from './nodes.js';

export const compoundValue = (s: Extract<Stmt, { readonly s: 'assignOp' }>): Expr => ({
  op: 'binop',
  type: s.target.type,
  bop: s.bop,
  a: s.target,
  b: s.expr,
});
