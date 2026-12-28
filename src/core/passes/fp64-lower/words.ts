import type { Width } from '../../fp64/df64-lib/vector-types.js';
import type { Expr } from '../../ir/nodes.js';
import { eachExpr } from '../../ir/visit.js';
import { f32T, type ShaderType } from '../../ir/types.js';
import { exprHasEffect } from '../effects.js';
import { pickField } from '../opt/member-fold.js';
import type { LowerCtx } from './context.js';
import { vecFT } from './mapping.js';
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

export const firstWord = (x: Expr, width: Width | 1, ctx: LowerCtx): Expr =>
  wordsOf(x, width, ctx)?.[0] ??
  (width === 1 ? { op: 'member', type: f32T, base: x, field: 'x' } : plane(x, width, 'hi'));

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

function writtenLanes(word: Expr, lanes: string, ctx: LowerCtx): readonly Expr[] | undefined {
  if (word.op !== 'construct') return undefined;
  const picked = new Set([...lanes].map((lane) => pickField(word, lane, new Map())));
  const isEachOnce = picked.size === lanes.length || picked.size === 1;
  const mayDiscard = word.args.some((arg) => !picked.has(arg) && callsAuthored(arg, ctx));
  const found = [...picked].filter((arg) => arg !== undefined);
  return isEachOnce && !mayDiscard && found.length === picked.size ? found : undefined;
}

export function lanesOfWord(word: Expr, lanes: string, ctx: LowerCtx): Expr {
  const written = writtenLanes(word, lanes, ctx);
  const type = lanes.length === 1 ? f32T : vecFT(lanes.length as Width);
  if (written === undefined) return { op: 'member', type, base: word, field: lanes };
  return lanes.length === 1 ? written[0]! : { op: 'construct', type, args: [...written] };
}
