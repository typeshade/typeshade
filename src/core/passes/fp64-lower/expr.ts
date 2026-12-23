import {
  vec64StructName,
  mat64StructName,
  vecFT,
  mapType,
  BINOP_FN,
  CMP_FN,
  CALL_FN,
  VEC_CALL_KIND,
  mat64Dim,
  VEC_BINOP_FN,
  VEC_CMP_FN,
} from './mapping.js';
import type { Expr } from '../../ir/nodes.js';
import {
  type ShaderType,
  f32T,
  boolT,
  vec2fT,
  isF64,
  isVec64,
  isMat64,
  structT,
  typeKey,
} from '../../ir/types.js';
import { dslError } from '../../diagnostics/error.js';
import { isKnownIntrinsic } from '../../intrinsics.js';
import { containsF64 } from './usage.js';
import type { LowerCtx } from './context.js';
import {
  pairLit,
  widen,
  plane,
  laneSwizzle,
  splatPair,
  callHelper,
  renormForCancel,
  renormForCancelVec,
  oneValue,
  exactScale,
  scaleIsSafe,
  vecPlanes,
  scaleVec,
  once,
  cheapMulDiv,
} from './pair.js';
import { castOf, integerCastOf } from '../../ir/cast-of.js';

export function lowerExpr(e: Expr, ctx: LowerCtx): Expr {
  const walk = (x: Expr): Expr => lowerExpr(x, ctx);
  if (isVec64(e.type)) ctx.vecWidths.add(e.type.n);
  if (isMat64(e.type)) {
    const n = mat64Dim(e.type);
    ctx.matWidths.add(n);
    ctx.vecWidths.add(n);
  }
  const pairOperand = (x: Expr): Expr => {
    if (isF64(x.type)) return walk(x);
    if (x.type.kind === 'scalar' && x.type.scalar === 'f32') return widen(walk(x));
    throw dslError('SD0041', `f64 op with a ${typeKey(x.type)} operand`);
  };
  const vecOperand = (x: Expr, n: 2 | 3 | 4): Expr => {
    if (isVec64(x.type)) return walk(x);
    return splatPair(pairOperand(x), n);
  };
  const lane = (lowered: Expr, n: 2 | 3 | 4, i: number): Expr =>
    laneSwizzle(lowered, n, 'xyzw'[i]!);

  switch (e.op) {
    case 'lit':
      return isF64(e.type) ? pairLit(e.value as number) : e;
    case 'constref':
    case 'externref':
    case 'overrideref':
    case 'param':
    case 'varref':
      return containsF64(e.type) ? { ...e, type: mapType(e.type) } : e;
    case 'binop': {
      if (isMat64(e.a.type)) {
        if (e.bop !== '*') throw dslError('SD0041', `binary op '${e.bop}' on ${typeKey(e.a.type)}`);
        const n = mat64Dim(e.a.type);
        if (isMat64(e.b.type))
          return callHelper(ctx, `df64_m${n}_matmul`, structT(mat64StructName(n)), [
            walk(e.a),
            walk(e.b),
          ]);
        if (isVec64(e.b.type))
          return callHelper(ctx, `df64_m${n}_matvec`, structT(vec64StructName(n)), [
            walk(e.a),
            walk(e.b),
          ]);
        throw dslError('SD0041', `matNxN<f64> '*' with a ${typeKey(e.b.type)} operand`);
      }
      if (isVec64(e.type)) {
        const n = e.type.n;
        const op = VEC_BINOP_FN[e.bop];
        if (op === undefined)
          throw dslError('SD0041', `binary op '${e.bop}' on ${typeKey(e.type)}`);
        const va = once(() => vecOperand(e.a, n));
        const vb = once(() => vecOperand(e.b, n));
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
        const renorm = (x: Expr): Expr =>
          op === 'sub' || op === 'div' ? renormForCancelVec(ctx, x, n) : x;
        return callHelper(ctx, `df64_v${n}_${op}`, structT(vec64StructName(n)), [
          renorm(va()),
          renorm(vb()),
        ]);
      }
      if (isF64(e.type)) {
        const fnName = BINOP_FN[e.bop];
        if (fnName === undefined)
          throw dslError('SD0041', `binary op '${e.bop}' on ${typeKey(e.a.type)}`);
        const la = once(() => pairOperand(e.a));
        const lb = once(() => pairOperand(e.b));
        if (e.bop === '*' || e.bop === '/') {
          const cheap = cheapMulDiv(e.bop, e.a, e.b, ctx, la, lb);
          if (cheap !== undefined) return cheap;
        }
        const renorm = (x: Expr): Expr =>
          fnName === 'df64_sub' || fnName === 'df64_div' ? renormForCancel(ctx, x) : x;
        return callHelper(ctx, fnName, vec2fT, [renorm(la()), renorm(lb())]);
      }
      return { ...e, a: walk(e.a), b: walk(e.b) };
    }
    case 'unop': {
      if (isF64(e.type)) return { op: 'unop', type: vec2fT, a: pairOperand(e.a) };
      if (isVec64(e.type)) {
        const n = e.type.n;
        const base = walk(e.a);
        const negPlane = (which: 'hi' | 'lo'): Expr => ({
          op: 'unop',
          type: vecFT(n),
          a: plane(base, n, which),
        });
        return {
          op: 'construct',
          type: structT(vec64StructName(n)),
          args: [negPlane('hi'), negPlane('lo')],
        };
      }
      return { ...e, a: walk(e.a) };
    }
    case 'compare':
      if (isF64(e.a.type) || isF64(e.b.type)) {
        return callHelper(ctx, CMP_FN[e.cop], boolT, [pairOperand(e.a), pairOperand(e.b)]);
      }
      if (isVec64(e.a.type) || isVec64(e.b.type)) {
        const t = e.a.type;
        if (
          !isVec64(t) ||
          typeKey(e.b.type) !== typeKey(t) ||
          typeKey(e.type) !== typeKey({ kind: 'vec', n: t.n, elem: 'bool' })
        ) {
          throw dslError(
            'SD0041',
            `compare '${e.cop}' of ${typeKey(e.a.type)} and ${typeKey(e.b.type)} typed ` +
              `${typeKey(e.type)}; two vec64s of one width compare into a vector of bools`,
          );
        }
        return callHelper(ctx, `df64_v${t.n}_${VEC_CMP_FN[e.cop]}`, e.type, [walk(e.a), walk(e.b)]);
      }
      return { ...e, a: walk(e.a), b: walk(e.b) };
    case 'logical':
      return { ...e, a: walk(e.a), b: walk(e.b) };
    case 'call': {
      const cast = castOf(e);
      if (cast === 'f64') {
        const a = e.args[0]!;
        return isF64(a.type) ? walk(a) : widen(walk(a));
      }
      if (e.fn === 'f64FromParts') {
        return { op: 'construct', type: vec2fT, args: [walk(e.args[0]!), walk(e.args[1]!)] };
      }
      if (e.fn === 'f64Parts') {
        return walk(e.args[0]!);
      }
      if (cast === 'f32' && e.args.length === 1 && isF64(e.args[0]!.type)) {
        return callHelper(ctx, 'df64_narrow', f32T, [walk(e.args[0]!)]);
      }
      if (e.fn === 'transpose' && isMat64(e.args[0]!.type)) {
        const n = mat64Dim(e.args[0]!.type);
        return callHelper(ctx, `df64_m${n}_transpose`, structT(mat64StructName(n)), [
          walk(e.args[0]!),
        ]);
      }
      if (isMat64(e.type) || e.args.some((a) => isMat64(a.type))) {
        if (isKnownIntrinsic(e.fn)) throw dslError('SD0041', `${e.fn}() on mat64 operands`);
      }
      if (
        (e.fn === 'dot' || e.fn === 'length' || e.fn === 'distance') &&
        isVec64(e.args[0]!.type)
      ) {
        const n = (e.args[0]!.type as Extract<ShaderType, { kind: 'vec64' }>).n;
        // Why: df64_sqr takes a lane once where df64_mul(li, li) took it twice, but every lane still spells
        // the lowered vector in its hi and its lo swizzle, so a call inside it runs 2n times unless CSE
        // merges the copies, which is wrong for a call that writes. That predates the square; not fixed here.
        const sumSquares = (laneAt: (i: number) => Expr): Expr => {
          let acc: Expr | undefined;
          for (let i = 0; i < n; i++) {
            const sq = callHelper(ctx, 'df64_sqr', vec2fT, [laneAt(i)]);
            acc = acc === undefined ? sq : callHelper(ctx, 'df64_add', vec2fT, [acc, sq]);
          }
          return acc!;
        };
        if (e.fn === 'dot') {
          if (oneValue(e.args[0]!, e.args[1]!, ctx)) {
            const v = walk(e.args[0]!);
            return sumSquares((i) => lane(v, n, i));
          }
          const a = walk(e.args[0]!);
          const b = walk(e.args[1]!);
          let acc: Expr | undefined;
          for (let i = 0; i < n; i++) {
            const prod = callHelper(ctx, 'df64_mul', vec2fT, [lane(a, n, i), lane(b, n, i)]);
            acc = acc === undefined ? prod : callHelper(ctx, 'df64_add', vec2fT, [acc, prod]);
          }
          return acc!;
        }
        if (e.fn === 'length') {
          const a = walk(e.args[0]!);
          return callHelper(ctx, 'df64_sqrt', vec2fT, [sumSquares((i) => lane(a, n, i))]);
        }
        const a = walk(e.args[0]!);
        const b = walk(e.args[1]!);
        return callHelper(ctx, 'df64_sqrt', vec2fT, [
          sumSquares((i) =>
            callHelper(ctx, 'df64_sub', vec2fT, [
              renormForCancel(ctx, lane(a, n, i)),
              renormForCancel(ctx, lane(b, n, i)),
            ]),
          ),
        ]);
      }
      if (isVec64(e.type) && VEC_CALL_KIND[e.fn] !== undefined) {
        const n = e.type.n;
        const sTy = structT(vec64StructName(n));
        const kind = VEC_CALL_KIND[e.fn]!;
        if (kind === 'unary') {
          const arg = vecOperand(e.args[0]!, n);
          const cancels =
            e.fn === 'fract' ||
            e.fn === 'round' ||
            e.fn === 'normalize' ||
            e.fn === 'sin' ||
            e.fn === 'cos';
          const a = cancels ? renormForCancelVec(ctx, arg, n) : arg;
          return callHelper(ctx, `df64_v${n}_${e.fn}`, sTy, [a]);
        }
        if (kind === 'binary') {
          return callHelper(ctx, `df64_v${n}_${e.fn}`, sTy, [
            vecOperand(e.args[0]!, n),
            vecOperand(e.args[1]!, n),
          ]);
        }
        const t = e.args[2]!;
        if (!(t.type.kind === 'scalar' && t.type.scalar === 'f32')) {
          throw dslError(
            'SD0041',
            `mix() on vec64 needs a scalar f32 interpolant, got ${typeKey(t.type)}`,
          );
        }
        return callHelper(ctx, `df64_v${n}_mix`, sTy, [
          renormForCancelVec(ctx, vecOperand(e.args[0]!, n), n),
          renormForCancelVec(ctx, vecOperand(e.args[1]!, n), n),
          walk(t),
        ]);
      }
      if (isVec64(e.type) || e.args.some((a) => isVec64(a.type))) {
        if (isKnownIntrinsic(e.fn) || cast !== undefined) {
          throw dslError('SD0041', `${e.fn}() on vec64 operands`);
        }
      }
      const touchesF64 = isF64(e.type) || e.args.some((a) => isF64(a.type));
      if (touchesF64) {
        const mapped = CALL_FN[e.fn];
        if (mapped !== undefined) {
          if (e.fn === 'mix') {
            const t = e.args[2]!;
            if (isF64(t.type))
              throw dslError('SD0041', 'mix() interpolant t must be f32 (narrow it with toF32)');
            return callHelper(ctx, mapped, vec2fT, [
              renormForCancel(ctx, pairOperand(e.args[0]!)),
              renormForCancel(ctx, pairOperand(e.args[1]!)),
              walk(t),
            ]);
          }
          if (e.fn === 'fract' || e.fn === 'round' || e.fn === 'sin' || e.fn === 'cos') {
            return callHelper(ctx, mapped, vec2fT, [renormForCancel(ctx, pairOperand(e.args[0]!))]);
          }
          const ret = isF64(e.type) ? vec2fT : mapType(e.type);
          return callHelper(ctx, mapped, ret, e.args.map(pairOperand));
        }
        if (isKnownIntrinsic(e.fn) || integerCastOf(e) !== undefined) {
          throw dslError('SD0041', `${e.fn}() on f64 operands`);
        }
      }
      return { ...e, type: mapType(e.type), args: e.args.map(walk) };
    }
    case 'member':
      if (isVec64(e.base.type)) {
        return laneSwizzle(walk(e.base), e.base.type.n, e.field);
      }
      return { ...e, type: mapType(e.type), base: walk(e.base) };
    case 'construct': {
      if (e.type.kind === 'vec64') {
        const n = e.type.n;
        const pairs = e.args.map(pairOperand);
        const planeOf = (c: 'x' | 'y'): Expr => ({
          op: 'construct',
          type: vecFT(n),
          args: pairs.map((pr): Expr => ({ op: 'member', type: f32T, base: pr, field: c })),
        });
        return {
          op: 'construct',
          type: structT(vec64StructName(n)),
          args: [planeOf('x'), planeOf('y')],
        };
      }
      if (e.type.kind === 'mat' && e.type.elem === 'f64') {
        const n = mat64Dim(e.type);
        return {
          op: 'construct',
          type: structT(mat64StructName(n)),
          args: e.args.map((a) => vecOperand(a, n)),
        };
      }
      if (
        (e.type.kind === 'vec' || e.type.kind === 'mat') &&
        e.args.some((a) => isF64(a.type) || isVec64(a.type))
      ) {
        throw dslError('SD0041', `${typeKey(e.type)} constructor with an f64 component`);
      }
      return { ...e, type: mapType(e.type), args: e.args.map(walk) };
    }
    case 'select':
      return {
        ...e,
        type: mapType(e.type),
        cond: walk(e.cond),
        ifTrue: walk(e.ifTrue),
        ifFalse: walk(e.ifFalse),
      };
    case 'index':
      return { ...e, type: mapType(e.type), base: walk(e.base), idx: walk(e.idx) };
    case 'matchExpr': {
      if (isF64(e.scrutinee.type))
        throw dslError('SD0041', 'matchExpr scrutinee must be an integer scalar, got f64');
      return {
        ...e,
        type: mapType(e.type),
        scrutinee: walk(e.scrutinee),
        cases: e.cases.map(([v, x]) => [v, walk(x)] as const),
        default: walk(e.default),
      };
    }
  }
}
