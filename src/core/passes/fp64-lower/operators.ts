import { dslError } from '../../diagnostics/error.js';
import { shapeName } from '../../fp64/df64-lib/matrix.js';
import type { Expr } from '../../ir/nodes.js';
import { boolT, isF64, isMat64, isVec64, typeKey, vec2fT } from '../../ir/types.js';
import type { LowerCtx, Walk } from './context.js';
import { negatedPlanes, vecOperand } from './lanes.js';
import { exactScaleOf } from './literals.js';
import { BINOP_HELPER, COMPARE_HELPER, mapType, vec64StructT } from './mapping.js';
import { callHelper, oneValue, operandWalk, pairOperand } from './pair.js';
import { readUnderScale, scaledPair, scaledVector, type InfinityReadBy } from './scale.js';
import { holdsF64 } from './usage.js';

type Binop = Extract<Expr, { op: 'binop' }>;
type Unop = Extract<Expr, { op: 'unop' }>;
type Compare = Extract<Expr, { op: 'compare' }>;

const TESTS_ITS_RESULT: ReadonlySet<string> = new Set(['add', 'sub', 'mul', 'div']);

const readOfInfinity = (op: string): InfinityReadBy =>
  TESTS_ITS_RESULT.has(op) ? 'highWord' : 'bothWords';

const helperOf = (e: Binop): string => {
  const helper = BINOP_HELPER[e.bop];
  if (helper === undefined) throw dslError('SD0041', `binary op '${e.bop}' on ${typeKey(e.type)}`);
  return helper;
};

function matrixHelper(e: Binop): string | undefined {
  const [a, b] = [e.a.type, e.b.type];
  if (isMat64(a) && isMat64(b)) {
    if (e.bop === '*') return `df64_m${shapeName(a)}_matmul${b.cols}`;
    if (e.bop === '+' || e.bop === '-') return `df64_m${shapeName(a)}_${helperOf(e)}`;
  } else if (e.bop === '*' && isMat64(a) && isVec64(b)) return `df64_m${shapeName(a)}_matvec`;
  else if (e.bop === '*' && isVec64(a) && isMat64(b)) return `df64_m${shapeName(b)}_vecmat`;
  return undefined;
}

function matrixBinop(e: Binop, ctx: LowerCtx, walk: Walk): Expr {
  const helper = matrixHelper(e);
  if (helper !== undefined) {
    const words = operandWalk(e, ctx, walk);
    return callHelper(ctx, helper, mapType(e.type), [words(e.a), words(e.b)]);
  }
  const [m, s] = isMat64(e.a.type) ? [e.a, e.b] : [e.b, e.a];
  if (e.bop !== '*' || isMat64(s.type) || !isMat64(m.type))
    throw dslError(
      'SD0041',
      `binary op '${e.bop}' on ${typeKey(e.a.type)} and ${typeKey(e.b.type)}`,
    );
  const args = [walk(m), pairOperand(s, walk)];
  return callHelper(ctx, `df64_m${shapeName(m.type)}_scale`, mapType(m.type), args);
}

const readBy =
  (read: InfinityReadBy, ctx: LowerCtx, walk: Walk): Walk =>
  (x) =>
    x.op === 'binop' && holdsF64(x.type) ? lowerBinop(x, ctx, walk, read) : walk(x);

function vectorBinop(e: Binop, read: InfinityReadBy, ctx: LowerCtx, walk: Walk): Expr {
  const n = (e.type as Extract<Expr['type'], { kind: 'vec64' }>).n;
  const scale = exactScaleOf(e);
  if (scale !== undefined) {
    const words = readBy(readUnderScale(scale.by, read), ctx, walk);
    return scaledVector(vecOperand(scale.of, n, ctx, words), n, scale.by, read, ctx);
  }
  const op = helperOf(e);
  const words = operandWalk(e, ctx, readBy(readOfInfinity(op), ctx, walk));
  const operands = [e.a, e.b].map((x) => vecOperand(x, n, ctx, words));
  return callHelper(ctx, `df64_v${n}_${op}`, vec64StructT(n), operands);
}

function scalarBinop(e: Binop, read: InfinityReadBy, ctx: LowerCtx, walk: Walk): Expr {
  const scale = exactScaleOf(e);
  if (scale !== undefined) {
    const words = readBy(readUnderScale(scale.by, read), ctx, walk);
    return scaledPair(pairOperand(scale.of, words), scale.by, read, ctx);
  }
  const op = helperOf(e);
  const words = operandWalk(e, ctx, readBy(readOfInfinity(op), ctx, walk));
  if (op === 'mul' && isF64(e.a.type) && oneValue(e.a, e.b, ctx))
    return callHelper(ctx, 'df64_sqr', vec2fT, [words(e.a)]);
  const operands = [e.a, e.b].map((x) => pairOperand(x, words));
  return callHelper(ctx, `df64_${op}`, vec2fT, operands);
}

export function lowerBinop(
  e: Binop,
  ctx: LowerCtx,
  walk: Walk,
  read: InfinityReadBy = 'bothWords',
): Expr {
  if (isMat64(e.a.type) || isMat64(e.b.type)) return matrixBinop(e, ctx, walk);
  if (isVec64(e.type)) return vectorBinop(e, read, ctx, walk);
  if (isF64(e.type)) return scalarBinop(e, read, ctx, walk);
  return { ...e, a: walk(e.a), b: walk(e.b) };
}

export function lowerUnop(e: Unop, ctx: LowerCtx, walk: Walk): Expr {
  if (isF64(e.type)) return { op: 'unop', type: vec2fT, a: pairOperand(e.a, walk) };
  if (isVec64(e.type)) return negatedPlanes(ctx, walk(e.a), e.type.n);
  return { ...e, a: walk(e.a) };
}

export function lowerCompare(e: Compare, ctx: LowerCtx, walk: Walk): Expr {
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
