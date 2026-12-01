import type { Expr, Stmt } from '../../ir/nodes.js';
import { boolT, u32T, type ShaderType } from '../../ir/types.js';

export const lit = (v: number, t: ShaderType = u32T): Expr => ({ op: 'lit', type: t, value: v });
export const ref = (name: string, type: ShaderType): Expr => ({ op: 'varref', type, name });
export const bin = (
  bop: '+' | '-' | '*' | '/' | '%' | '<<' | '|' | '&',
  a: Expr,
  b: Expr,
  t: ShaderType = u32T,
): Expr => ({
  op: 'binop',
  type: t,
  bop,
  a,
  b,
});
export const call = (fn: string, type: ShaderType, args: Expr[]): Expr => ({
  op: 'call',
  type,
  fn,
  args,
});
export const member = (base: Expr, field: string, type: ShaderType): Expr => ({
  op: 'member',
  type,
  base,
  field,
});
export const index = (base: Expr, idx: Expr, type: ShaderType): Expr => ({
  op: 'index',
  type,
  base,
  idx,
});
export const assign = (target: Expr, expr: Expr): Stmt => ({ s: 'assign', target, expr });
export const cmp = (cop: '<' | '>=' | '==' | '!=', a: Expr, b: Expr): Expr => ({
  op: 'compare',
  type: boolT,
  cop,
  a,
  b,
});
