import type { Expr } from '../../ir/index.js';
import { boolT, u32T, vec2uT, type ShaderType } from '../../ir/types.js';

export const lit = (value: number): Expr => ({ op: 'lit', type: u32T, value });
export const ref = (name: string, type: ShaderType): Expr => ({ op: 'varref', type, name });
export const param = (name: string, type: ShaderType): Expr =>
  ({ op: 'param', type, name }) as Expr;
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
export const add = (a: Expr, b: Expr): Expr => ({ op: 'binop', type: u32T, bop: '+', a, b });
export const mul = (a: Expr, b: Expr): Expr => ({ op: 'binop', type: u32T, bop: '*', a, b });
export const cmp = (cop: string, a: Expr, b: Expr): Expr =>
  ({ op: 'compare', type: boolT, cop, a, b }) as Expr;
export const and = (a: Expr, b: Expr): Expr =>
  ({ op: 'logical', type: boolT, lop: '&&', a, b }) as Expr;
export const or = (a: Expr, b: Expr): Expr =>
  ({ op: 'logical', type: boolT, lop: '||', a, b }) as Expr;
export const vec2u = (x: Expr, y: Expr): Expr => ({
  op: 'construct',
  type: vec2uT,
  args: [x, y],
});

export function retypeType(t: ShaderType): ShaderType {
  if (t.kind === 'atomic' && t.elem === 'vec2u') return vec2uT;
  if (t.kind === 'array') return { ...t, elem: retypeType(t.elem) };
  return t;
}
