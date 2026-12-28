import type { Expr, FuncDecl } from '../../ir/nodes.js';
import { type ShaderType, typeKey } from '../../ir/types.js';
import { refuse, shown } from './refusal.js';

export const F32: ShaderType = { kind: 'scalar', scalar: 'f32' };
const BOOL: ShaderType = { kind: 'scalar', scalar: 'bool' };

export const lit = (value: number): Expr => ({ op: 'lit', type: F32, value });
export const bin = (bop: '+' | '-' | '*' | '/', a: Expr, b: Expr, type: ShaderType): Expr => ({
  op: 'binop',
  type,
  bop,
  a,
  b,
});
export const neg = (a: Expr): Expr => ({ op: 'unop', type: a.type, a });
export const call = (fn: string, args: readonly Expr[], type: ShaderType): Expr => ({
  op: 'call',
  type,
  fn,
  args,
});
export const callOf = (decl: FuncDecl, args: readonly Expr[]): Expr => ({
  op: 'call',
  type: decl.ret,
  fn: decl.name,
  args,
  declRef: decl,
});
export const cmp = (cop: '<' | '>', a: Expr, b: Expr): Expr => ({
  op: 'compare',
  type: a.type.kind === 'vec' ? { kind: 'vec', n: a.type.n, elem: 'bool' } : BOOL,
  cop,
  a,
  b,
});
export const pick = (cond: Expr, ifTrue: Expr, ifFalse: Expr): Expr => ({
  op: 'select',
  type: ifTrue.type,
  cond,
  ifTrue,
  ifFalse,
});

export function zero(t: ShaderType): Expr {
  if (t.kind === 'scalar') return lit(0);
  if (t.kind === 'vec') {
    const v: ShaderType = { kind: 'vec', n: t.n, elem: 'f32' };
    return { op: 'construct', type: v, args: [lit(0)] };
  }
  if (t.kind === 'mat') {
    const col: ShaderType = { kind: 'vec', n: t.rows, elem: 'f32' };
    return {
      op: 'construct',
      type: t,
      args: Array.from({ length: t.cols }, () => zero(col)),
    };
  }
  throw refuse(`no zero tangent for ${shown(t)}`);
}

function fit(x: Expr, type: ShaderType): Expr {
  if (typeKey(x.type) === typeKey(type)) return x;
  if (x.type.kind === 'scalar' && type.kind === 'vec') return { op: 'construct', type, args: [x] };
  throw refuse(`cannot widen a ${shown(x.type)} tangent to ${shown(type)}`);
}

export const add = (x: Expr | null, y: Expr | null, type: ShaderType): Expr | null =>
  x === null
    ? y === null
      ? null
      : fit(y, type)
    : y === null
      ? fit(x, type)
      : bin('+', x, y, type);
export const sub = (x: Expr | null, y: Expr | null, type: ShaderType): Expr | null =>
  x === null
    ? y === null
      ? null
      : neg(fit(y, type))
    : y === null
      ? fit(x, type)
      : bin('-', x, y, type);
export const scale = (x: Expr, y: Expr | null, type: ShaderType): Expr | null =>
  y === null ? null : bin('*', x, y, type);
