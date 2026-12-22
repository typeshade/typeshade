import type { Expr, Stmt } from './nodes.js';

type Binop = Extract<Expr, { readonly op: 'binop' }>;

export const compoundValue = (s: Extract<Stmt, { readonly s: 'assignOp' }>): Binop => ({
  op: 'binop',
  type: s.target.type,
  bop: s.bop,
  a: s.target,
  b: s.expr,
});
