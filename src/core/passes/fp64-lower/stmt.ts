import { dslError } from '../../diagnostics/error.js';
import type { Expr, Stmt } from '../../ir/nodes.js';
import { isF64, typeKey, type ShaderType } from '../../ir/types.js';
import type { LowerCtx, Walk } from './context.js';
import { lowerExpr } from './expr.js';
import { formOf } from './form.js';
import { mapType } from './mapping.js';
import { pairOperand, settled } from './pair.js';
import { unroundedProduct } from './product-sums.js';
import { containsF64, holdsF64 } from './usage.js';
import { lowerSplitWrite, pinnedPlace, splitsWrite } from './writes.js';

type Assign = Extract<Stmt, { s: 'assign' }>;

function written(by: Stmt, name: string | undefined, value: Expr, ctx: LowerCtx, walk: Walk): Expr {
  if (ctx.settledWrites.has(by)) return settled(ctx, value, walk(value));
  const product =
    name !== undefined && ctx.unrounded.has(name)
      ? unroundedProduct(value, formOf(value.type, ctx), ctx, walk)
      : undefined;
  return product ?? walk(value);
}

function stored(target: ShaderType, value: Expr, walk: Walk): Expr {
  if (typeKey(value.type) === typeKey(target)) return walk(value);
  if (isF64(target) && value.type.kind === 'scalar' && value.type.scalar === 'f32')
    return pairOperand(value, walk);
  throw dslError('SD0041', `assign of ${typeKey(value.type)} to a target of ${typeKey(target)}`);
}

function lowerAssign(s: Assign, ctx: LowerCtx, walk: Walk): Stmt[] {
  const { target, expr } = s;
  if (!containsF64(target.type)) return [{ ...s, target: walk(target), expr: walk(expr) }];
  if (splitsWrite(target))
    return lowerSplitWrite(target, expr, stored(target.type, expr, walk), ctx, walk);
  if (!holdsF64(target.type)) return [{ ...s, target: walk(target), expr: walk(expr) }];
  const name = target.op === 'varref' ? target.name : undefined;
  const words = (x: Expr): Expr => written(s, name, x, ctx, walk);
  return [{ ...s, target: walk(target), expr: stored(target.type, expr, words) }];
}

function lowerCompound(s: Extract<Stmt, { s: 'assignOp' }>, ctx: LowerCtx, walk: Walk): Stmt[] {
  if (!holdsF64(s.target.type)) return [{ ...s, target: walk(s.target), expr: walk(s.expr) }];
  const [target, before] = pinnedPlace(s.target, s.expr, ctx, walk);
  const expr: Expr = {
    op: 'binop',
    type: target.type,
    bop: s.bop,
    a: target,
    b: s.expr,
  };
  return [...before, ...lowerAssign({ s: 'assign', target, expr }, ctx, walk)];
}

function only(lowered: Stmt[], what: string): Stmt {
  if (lowered.length === 1) return lowered[0]!;
  throw dslError('SD0041', `a write to one lane of an f64 vector in the ${what} of a for`);
}

export function lowerStmt(s: Stmt, ctx: LowerCtx): Stmt[] {
  const walk = (x: Expr): Expr => lowerExpr(x, ctx);
  const block = (body: readonly Stmt[]): Stmt[] => body.flatMap((b) => lowerStmt(b, ctx));
  switch (s.s) {
    case 'let':
      return [{ ...s, expr: written(s, s.name, s.expr, ctx, walk) }];
    case 'call':
      return [{ ...s, expr: walk(s.expr) }];
    case 'var':
      return [
        {
          ...s,
          type: mapType(s.type),
          ...(s.init !== undefined ? { init: written(s, s.name, s.init, ctx, walk) } : {}),
        },
      ];
    case 'assign':
      return lowerAssign(s, ctx, walk);
    case 'assignOp':
      return lowerCompound(s, ctx, walk);
    case 'return':
      return [s.expr !== undefined ? { ...s, expr: walk(s.expr) } : s];
    case 'if':
      return [
        {
          ...s,
          arms: s.arms.map((arm) => ({
            cond: walk(arm.cond),
            body: block(arm.body),
          })),
          ...(s.elseBody ? { elseBody: block(s.elseBody) } : {}),
        },
      ];
    case 'for':
      return [
        {
          ...s,
          init: only(lowerStmt(s.init, ctx), 'initializer'),
          cond: walk(s.cond),
          update: only(lowerStmt(s.update, ctx), 'update'),
          body: block(s.body),
        },
      ];
    case 'switch':
      return [
        {
          ...s,
          scrut: walk(s.scrut),
          cases: s.cases.map((c) => ({ ...c, body: block(c.body) })),
          ...(s.defaultBody ? { defaultBody: block(s.defaultBody) } : {}),
        },
      ];
    case 'break':
    case 'continue':
    case 'discard':
    case 'placeholder':
    case 'raw':
      return [s];
  }
}
