import type { Expr } from '../../core/ir/nodes.js';

export const isPlace = (e: Expr): boolean =>
  e.op === 'member' || e.op === 'index'
    ? isPlace(e.base)
    : e.op === 'varref' || e.op === 'param' || e.op === 'constref' || e.op === 'externref';

export const isPlaceOfConstant = (e: Expr): boolean =>
  e.op === 'member' || e.op === 'index' ? isPlaceOfConstant(e.base) : e.op === 'constref';

export function rootName(e: Expr): string | undefined {
  let at = e;
  while (at.op === 'member' || at.op === 'index') at = at.base;
  return at.op === 'varref' || at.op === 'param' ? at.name : undefined;
}

export const indexesOf = (e: Expr): readonly Expr[] =>
  e.op === 'index' ? [...indexesOf(e.base), e.idx] : e.op === 'member' ? indexesOf(e.base) : [];
