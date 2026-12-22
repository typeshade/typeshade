import { dslError } from '../../diagnostics/error.js';
import { shapeName } from '../../fp64/df64-lib/matrix.js';
import type { Expr } from '../../ir/nodes.js';
import { boolT, isF64, isMat64, isVec64, typeKey, vec2fT } from '../../ir/types.js';
import type { LowerCtx, Walk } from './context.js';
import { BINOP_HELPER, COMPARE_HELPER, mapType, vec64StructT, vecFT } from './mapping.js';
import {
  callHelper,
  cheapMulDiv,
  exactScale,
  once,
  pairOperand,
  plane,
  renormForCancel,
  renormForCancelVec,
  scaleIsSafe,
  scaleVec,
  vecOperand,
  vecPlanes,
} from './pair.js';

type Binop = Extract<Expr, { op: 'binop' }>;
type Unop = Extract<Expr, { op: 'unop' }>;
type Compare = Extract<Expr, { op: 'compare' }>;

const CANCELLING: ReadonlySet<string> = new Set(['sub', 'div', 'rem']);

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
  if (helper !== undefined) return callHelper(ctx, helper, mapType(e.type), [walk(e.a), walk(e.b)]);
  const [m, s] = isMat64(e.a.type) ? [e.a, e.b] : [e.b, e.a];
  if (e.bop !== '*' || isMat64(s.type) || !isMat64(m.type))
    throw dslError(
      'SD0041',
      `binary op '${e.bop}' on ${typeKey(e.a.type)} and ${typeKey(e.b.type)}`,
    );
  const args = [walk(m), pairOperand(s, walk)];
  return callHelper(ctx, `df64_m${shapeName(m.type)}_scale`, mapType(m.type), args);
}

function vectorBinop(e: Binop, ctx: LowerCtx, walk: Walk): Expr {
  const n = (e.type as Extract<Expr['type'], { kind: 'vec64' }>).n;
  const op = helperOf(e);
  const va = once(() => vecOperand(e.a, n, walk));
  const vb = once(() => vecOperand(e.b, n, walk));
  if (op === 'mul' || op === 'div') {
    const sb = isVec64(e.a.type) ? exactScale(e.b, op === 'div') : undefined;
    const sa = op === 'mul' && isVec64(e.b.type) ? exactScale(e.a, false) : undefined;
    const [lv, s] = sb !== undefined ? [va, sb] : [vb, sa];
    if (s !== undefined) {
      if (s === 1) return lv();
      const planes = vecPlanes(lv(), n);
      if (planes !== undefined && scaleIsSafe(lv(), s, ctx)) return scaleVec(planes, n, s);
    }
  }
  const settled = (x: Expr): Expr => (CANCELLING.has(op) ? renormForCancelVec(ctx, x, n) : x);
  return callHelper(ctx, `df64_v${n}_${op}`, vec64StructT(n), [settled(va()), settled(vb())]);
}

function scalarBinop(e: Binop, ctx: LowerCtx, walk: Walk): Expr {
  const op = helperOf(e);
  const la = once(() => pairOperand(e.a, walk));
  const lb = once(() => pairOperand(e.b, walk));
  if (e.bop === '*' || e.bop === '/') {
    const cheap = cheapMulDiv(e.bop, e.a, e.b, ctx, la, lb);
    if (cheap !== undefined) return cheap;
  }
  const settled = (x: Expr): Expr => (CANCELLING.has(op) ? renormForCancel(ctx, x) : x);
  return callHelper(ctx, `df64_${op}`, vec2fT, [settled(la()), settled(lb())]);
}

export function lowerBinop(e: Binop, ctx: LowerCtx, walk: Walk): Expr {
  if (isMat64(e.a.type) || isMat64(e.b.type)) return matrixBinop(e, ctx, walk);
  if (isVec64(e.type)) return vectorBinop(e, ctx, walk);
  if (isF64(e.type)) return scalarBinop(e, ctx, walk);
  return { ...e, a: walk(e.a), b: walk(e.b) };
}

export function lowerUnop(e: Unop, walk: Walk): Expr {
  if (isF64(e.type)) return { op: 'unop', type: vec2fT, a: pairOperand(e.a, walk) };
  if (!isVec64(e.type)) return { ...e, a: walk(e.a) };
  const n = e.type.n;
  const base = walk(e.a);
  const negated = (which: 'hi' | 'lo'): Expr => ({
    op: 'unop',
    type: vecFT(n),
    a: plane(base, n, which),
  });
  return {
    op: 'construct',
    type: vec64StructT(n),
    args: [negated('hi'), negated('lo')],
  };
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
