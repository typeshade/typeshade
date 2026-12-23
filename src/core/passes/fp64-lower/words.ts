import type { Width } from '../../fp64/df64-lib/vector-types.js';
import type { Expr } from '../../ir/nodes.js';
import { eachExpr } from '../../ir/visit.js';
import { f32T, type ShaderType } from '../../ir/types.js';
import { exprHasEffect } from '../effects.js';
import { pickField } from '../opt/member-fold.js';
import type { LowerCtx } from './context.js';
import { plane } from './pair.js';

type Words = readonly [first: Expr, second: Expr];

function isNamed(x: Expr): boolean {
  switch (x.op) {
    case 'varref':
    case 'param':
    case 'constref':
      return true;
    case 'member':
      return isNamed(x.base);
    case 'index':
      return isNamed(x.base) && isRepeatable(x.idx);
    default:
      return false;
  }
}

export const isRepeatable = (x: Expr): boolean => x.op === 'lit' || isNamed(x);

export function wordsOf(x: Expr, width: Width | 1, ctx: LowerCtx): Words | undefined {
  if (x.op === 'construct' && x.args.length === 2 && !exprHasEffect(x, ctx.writes))
    return [x.args[0]!, x.args[1]!];
  if (!isNamed(x)) return undefined;
  if (width !== 1) return [plane(x, width, 'hi'), plane(x, width, 'lo')];
  const word = (field: 'x' | 'y'): Expr => ({ op: 'member', type: f32T, base: x, field });
  return [word('x'), word('y')];
}

export function eachWord(
  type: ShaderType,
  operands: readonly (Words | undefined)[],
  made: (words: Expr[]) => Expr,
): Expr | undefined {
  const words = operands.filter((w) => w !== undefined);
  if (words.length < operands.length) return undefined;
  const args = [made(words.map(([first]) => first)), made(words.map(([, second]) => second))];
  return { op: 'construct', type, args };
}

function callsAuthored(x: Expr, ctx: LowerCtx): boolean {
  let found = false;
  eachExpr(x, (at) => {
    found ||= at.op === 'call' && (at.declRef !== undefined || ctx.fnNames.has(at.fn));
  });
  return found;
}

export function laneOf(word: Expr, lane: string, ctx: LowerCtx): Expr {
  const written = word.op === 'construct' ? word.args : [];
  const picked = word.op === 'construct' ? pickField(word, lane, new Map()) : undefined;
  const mayDiscard = written.some((arg) => arg !== picked && callsAuthored(arg, ctx));
  if (picked !== undefined && !mayDiscard) return picked;
  return { op: 'member', type: f32T, base: word, field: lane };
}
