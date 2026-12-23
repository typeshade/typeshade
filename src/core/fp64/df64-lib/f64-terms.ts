import { f64T, Let, Node, u32, type ReadonlyNode, type ShaderType } from '../../ir/index.js';
import { callFn } from '../../ir/call-fn.js';
import type { Shape } from './matrix.js';
import type { Width } from './vector-types.js';

export type F64 = ReadonlyNode<'f64'>;
export type Vec64 = ReadonlyNode<'vec3<f64>'>;
export type Mat64 = ReadonlyNode<'mat3x3<f64>'>;

export const vec64Of = (n: Width): ShaderType => ({ kind: 'vec64', n });
export const mat64Of = ({ cols, rows }: Shape): ShaderType => ({
  kind: 'mat',
  cols,
  rows,
  elem: 'f64',
});

export const literal = (value: number): F64 => new Node({ op: 'lit', type: f64T, value });
export const call64 = (name: string, ...args: ReadonlyNode[]): F64 => callFn(name, f64T, ...args);
export const either = (cond: ReadonlyNode<'bool'>, yes: F64, no: F64): F64 =>
  cond.select(Let(yes), Let(no));
export const signed = (x: F64, magnitude: F64): F64 => {
  const value = Let(magnitude);
  return x.lt(0).select(value.neg(), value);
};

export const laneOf = (v: ReadonlyNode, lane: string): F64 =>
  new Node({ op: 'member', type: f64T, base: v.expr, field: lane });
export const columnOf = (m: ReadonlyNode, j: number, rows: Width): Vec64 =>
  new Node({
    op: 'index',
    type: vec64Of(rows),
    base: m.expr,
    idx: u32(j).expr,
  });
