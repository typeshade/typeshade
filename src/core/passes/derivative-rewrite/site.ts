import type { Expr, Stmt } from '../../ir/nodes.js';
import type { Frame, Site } from './types.js';
import { contains, blocksOf } from './walk.js';

function holds(s: Stmt, target: Expr): 'direct' | 'header' | undefined {
  switch (s.s) {
    case 'let':
      return contains(s.expr, target) ? 'direct' : undefined;
    case 'var':
      return s.init !== undefined && contains(s.init, target) ? 'direct' : undefined;
    case 'assign':
    case 'assignOp':
      return contains(s.target, target) || contains(s.expr, target) ? 'direct' : undefined;
    case 'call':
      return contains(s.expr, target) ? 'direct' : undefined;
    case 'return':
      return s.expr !== undefined && contains(s.expr, target) ? 'direct' : undefined;
    case 'if':
      return s.arms.some((a) => contains(a.cond, target)) ? 'direct' : undefined;
    case 'switch':
      return contains(s.scrut, target) ? 'direct' : undefined;
    case 'for':
      if (holds(s.init, target) !== undefined) return 'direct';
      return contains(s.cond, target) || holds(s.update, target) !== undefined
        ? 'header'
        : undefined;
    default:
      return undefined;
  }
}

export function findSite(
  block: readonly Stmt[],
  target: Expr,
  frames: Frame[] = [],
): Site | undefined {
  for (let i = 0; i < block.length; i++) {
    const s = block[i]!;
    const h = holds(s, target);
    if (h !== undefined) {
      return { frames: [...frames, { block, index: i }], inLoopHeader: h === 'header' };
    }
    for (const b of blocksOf(s)) {
      const r = findSite(b, target, [...frames, { block, index: i }]);
      if (r !== undefined) return r;
    }
  }
  return undefined;
}

export function rootName(e: Expr): string | undefined {
  if (e.op === 'varref' || e.op === 'param') return e.name;
  if (e.op === 'member' || e.op === 'index') return rootName(e.base);
  return undefined;
}

export function targetIndices(e: Expr): Expr[] {
  if (e.op === 'index') return [e.idx, ...targetIndices(e.base)];
  if (e.op === 'member') return targetIndices(e.base);
  return [];
}
