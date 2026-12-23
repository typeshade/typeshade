import { dslError } from '../../diagnostics/error.js';
import type { Expr } from '../../ir/nodes.js';
import { boolT, isF64, isVec64, typeKey } from '../../ir/types.js';
import type { LowerCtx, Walk } from './context.js';
import { construct } from './lanes.js';
import { sameLiteral } from './literals.js';
import { COMPARE_HELPER, vecFT } from './mapping.js';
import { callHelper, litF32, pairOperand } from './pair.js';
import { firstWord } from './words.js';

type Compare = Extract<Expr, { op: 'compare' }>;

const isZero = (x: Expr): boolean => sameLiteral(x) === 0;

// Why: a normalized pair has the sign of its first word, and it is zero only when that word is.
function comparedWithZero(e: Compare, ctx: LowerCtx, walk: Walk): Expr | undefined {
  const isLeftZero = isZero(e.a);
  const value = isLeftZero ? e.b : e.a;
  if (!(isLeftZero || isZero(e.b)) || !(isF64(value.type) || isVec64(value.type))) return undefined;
  const width = isVec64(value.type) ? value.type.n : 1;
  const zero = width === 1 ? litF32(0) : construct(vecFT(width), [litF32(0)]);
  const word = firstWord(walk(value), width, ctx);
  return isLeftZero ? { ...e, a: zero, b: word } : { ...e, a: word, b: zero };
}

function comparedPairs(e: Compare, ctx: LowerCtx, walk: Walk): Expr {
  const [a, b] = [e.a.type, e.b.type];
  if (isF64(a) || isF64(b)) {
    const args = [pairOperand(e.a, walk), pairOperand(e.b, walk)];
    return callHelper(ctx, `df64_${COMPARE_HELPER[e.cop]}`, boolT, args);
  }
  if (!isVec64(a) && !isVec64(b)) return { ...e, a: walk(e.a), b: walk(e.b) };
  if (
    !isVec64(a) ||
    typeKey(b) !== typeKey(a) ||
    typeKey(e.type) !== typeKey({ kind: 'vec', n: a.n, elem: 'bool' })
  )
    throw dslError(
      'SD0041',
      `compare '${e.cop}' of ${typeKey(a)} and ${typeKey(b)} typed ` +
        `${typeKey(e.type)}; two vec64s of one width compare into a vector of bools`,
    );
  return callHelper(ctx, `df64_v${a.n}_${COMPARE_HELPER[e.cop]}`, e.type, [walk(e.a), walk(e.b)]);
}

export const lowerCompare = (e: Compare, ctx: LowerCtx, walk: Walk): Expr =>
  comparedWithZero(e, ctx, walk) ?? comparedPairs(e, ctx, walk);
