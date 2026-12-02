import { vec64StructName, mapType, BINOP_FN, VEC_BINOP_FN } from './mapping.js';
import type { Expr, Stmt } from '../../ir/nodes.js';
import { vec2fT, isF64, isVec64, structT, typeKey } from '../../ir/types.js';
import { dslError } from '../../diagnostics/error.js';
import type { LowerCtx } from './context.js';
import { widen, once, cheapMulDiv } from './pair.js';
import { lowerExpr } from './expr.js';

export function lowerStmt(s: Stmt, ctx: LowerCtx): Stmt {
  const walk = (x: Expr): Expr => lowerExpr(x, ctx);
  switch (s.s) {
    case 'let':
      return { ...s, expr: walk(s.expr) };
    case 'var':
      return {
        ...s,
        type: mapType(s.type),
        ...(s.init !== undefined ? { init: walk(s.init) } : {}),
      };
    case 'assign': {
      if (isVec64(s.target.type) && !isVec64(s.expr.type)) {
        throw dslError(
          'SD0041',
          `assign of ${typeKey(s.expr.type)} to a ${typeKey(s.target.type)} target`,
        );
      }
      if (isF64(s.target.type) && !isF64(s.expr.type)) {
        const value =
          s.expr.type.kind === 'scalar' && s.expr.type.scalar === 'f32'
            ? widen(walk(s.expr))
            : (() => {
                throw dslError('SD0041', `assign of ${typeKey(s.expr.type)} to an f64 target`);
              })();
        return { s: 'assign', target: walk(s.target), expr: value };
      }
      return { ...s, target: walk(s.target), expr: walk(s.expr) };
    }
    case 'call':
      return { ...s, expr: walk(s.expr) };
    case 'assignOp': {
      if (isVec64(s.target.type)) {
        const n = s.target.type.n;
        const op = VEC_BINOP_FN[s.bop];
        if (op === undefined)
          throw dslError('SD0041', `compound assign '${s.bop}=' on ${typeKey(s.target.type)}`);
        const target = lowerExpr(s.target, ctx);
        ctx.used.add(`df64_v${n}_${op}`);
        const rhs = isVec64(s.expr.type)
          ? lowerExpr(s.expr, ctx)
          : (() => {
              throw dslError('SD0041', `'${s.bop}=' of ${typeKey(s.expr.type)} on vec64`);
            })();
        return {
          s: 'assign',
          target,
          expr: {
            op: 'call',
            type: structT(vec64StructName(n)),
            fn: `df64_v${n}_${op}`,
            args: [target, rhs],
          },
        };
      }
      if (isF64(s.target.type)) {
        const fnName = BINOP_FN[s.bop];
        if (fnName === undefined) throw dslError('SD0041', `compound assign '${s.bop}=' on f64`);
        const target = walk(s.target);
        const rhs = once(() =>
          isF64(s.expr.type)
            ? walk(s.expr)
            : s.expr.type.kind === 'scalar' && s.expr.type.scalar === 'f32'
              ? widen(walk(s.expr))
              : (() => {
                  throw dslError('SD0041', `'${s.bop}=' of ${typeKey(s.expr.type)} on f64`);
                })(),
        );
        if (s.bop === '*' || s.bop === '/') {
          const cheap = cheapMulDiv(s.bop, s.target, s.expr, ctx, () => target, rhs);
          if (cheap !== undefined) return { s: 'assign', target, expr: cheap };
        }
        ctx.used.add(fnName);
        return {
          s: 'assign',
          target,
          expr: { op: 'call', type: vec2fT, fn: fnName, args: [target, rhs()] },
        };
      }
      return { ...s, target: walk(s.target), expr: walk(s.expr) };
    }
    case 'return':
      return s.expr !== undefined ? { ...s, expr: walk(s.expr) } : s;
    case 'if':
      return {
        ...s,
        arms: s.arms.map((arm) => ({
          cond: walk(arm.cond),
          body: arm.body.map((b) => lowerStmt(b, ctx)),
        })),
        ...(s.elseBody ? { elseBody: s.elseBody.map((b) => lowerStmt(b, ctx)) } : {}),
      };
    case 'for':
      return {
        ...s,
        init: lowerStmt(s.init, ctx),
        cond: walk(s.cond),
        update: lowerStmt(s.update, ctx),
        body: s.body.map((b) => lowerStmt(b, ctx)),
      };
    case 'switch':
      return {
        ...s,
        scrut: walk(s.scrut),
        cases: s.cases.map((c) => ({ ...c, body: c.body.map((b) => lowerStmt(b, ctx)) })),
        ...(s.defaultBody ? { defaultBody: s.defaultBody.map((b) => lowerStmt(b, ctx)) } : {}),
      };
    case 'check':
      return { ...s, fail: walk(s.fail) };
    case 'break':
    case 'continue':
    case 'discard':
    case 'placeholder':
    case 'raw':
      return s;
  }
}
