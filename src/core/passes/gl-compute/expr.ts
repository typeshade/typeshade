import type { Expr, Stmt } from '../../ir/nodes.js';
import { boolT, i32T, u32T, vec2iT, vec4uT, type ShaderType } from '../../ir/types.js';
import type { GlComputeLayout } from './constants.js';

export const lit = (v: number, t: ShaderType = u32T): Expr => ({ op: 'lit', type: t, value: v });
export const ref = (name: string, type: ShaderType): Expr & { op: 'varref' } => ({
  op: 'varref',
  type,
  name,
});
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

export const texU32: ShaderType = { kind: 'texture', dim: '2d-array', elem: 'u32' } as ShaderType;

export const fetchIn =
  ({ width, layerRows }: GlComputeLayout) =>
  (tex: string, w: Expr): Expr => {
    const row = bin('/', w, lit(width));
    const coords: Expr = {
      op: 'construct',
      type: vec2iT,
      args: [
        call('i32', i32T, [bin('%', w, lit(width))]),
        call('i32', i32T, [bin('%', row, lit(layerRows))]),
      ],
    };
    const layer = call('i32', i32T, [bin('/', row, lit(layerRows))]);
    return member(
      call('textureLoadArray', vec4uT, [ref(tex, texU32), coords, layer, lit(0, i32T)]),
      'x',
      u32T,
    );
  };
