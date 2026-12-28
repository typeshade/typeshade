import type { Expr } from './nodes.js';

export type CastName = 'f32' | 'i32' | 'u32' | 'f64';

const CASTS: ReadonlySet<string> = new Set<CastName>(['f32', 'i32', 'u32', 'f64']);

export const castOf = (e: Expr): CastName | undefined =>
  e.op === 'call' && e.declRef === undefined && CASTS.has(e.fn) ? (e.fn as CastName) : undefined;

export function integerCastOf(e: Expr): 'i32' | 'u32' | undefined {
  const cast = castOf(e);
  return cast === 'i32' || cast === 'u32' ? cast : undefined;
}

export function saturatingCastOf(e: Expr & { op: 'call' }): 'i32' | 'u32' | undefined {
  const cast = integerCastOf(e);
  const source = cast === undefined ? undefined : e.args[0]!.type;
  const float = source?.kind === 'f64' || (source?.kind === 'scalar' && source.scalar === 'f32');
  return float ? cast : undefined;
}
