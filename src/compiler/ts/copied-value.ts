import type { Expr } from '../../core/ir/nodes.js';

export const COPIED = '__copiedValue';

export const asCopy = (e: Expr): Expr => ({ ...e, [COPIED]: true }) as Expr;

export const isCopy = (e: Expr): boolean => (e as { [COPIED]?: true })[COPIED] === true;
