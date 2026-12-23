import { isBuiltinCall } from '../../builtin-ids.js';
import type { Expr } from '../../ir/nodes.js';
import { isF64, isMat64, typeKey } from '../../ir/types.js';
import type { LowerCtx, Walk } from './context.js';
import type { Form } from './form.js';
import { exactScaleOf } from './literals.js';
import { callHelper, oneValue, operandWalk } from './pair.js';
import { holdsF64 } from './usage.js';

export type Binop = Extract<Expr, { op: 'binop' }>;

export const isSum = (e: Binop): boolean => e.bop === '+' || e.bop === '-';

export function holdsProduct(x: Expr, unrounded: ReadonlySet<string>): boolean {
  if (x.op === 'varref') return unrounded.has(x.name);
  if (x.op === 'call') return isBuiltinCall(x) && x.fn === 'dot' && isF64(x.type);
  if (x.op !== 'binop' || !holdsF64(x.type)) return false;
  const scale = exactScaleOf(x);
  if (scale !== undefined) return holdsProduct(scale.of, unrounded);
  return isSum(x) ? holdsProduct(x.a, unrounded) || holdsProduct(x.b, unrounded) : x.bop === '*';
}

export function unroundedProduct(x: Expr, form: Form, ctx: LowerCtx, walk: Walk): Expr | undefined {
  if (x.op !== 'binop') return undefined;
  const scale = exactScaleOf(x);
  if (scale !== undefined) {
    const product = unroundedProduct(scale.of, form, ctx, walk);
    return product && form.scaled(product, scale.by, 'highWord');
  }
  if (x.bop !== '*' || isMat64(x.a.type) || isMat64(x.b.type)) return undefined;
  if (isF64(x.type) && isF64(x.a.type) && oneValue(x.a, x.b, ctx))
    return callHelper(ctx, 'df64_square', form.type, [walk(x.a)]);
  const factors = [form.words(x.a, walk), form.words(x.b, walk)];
  return callHelper(ctx, `${form.prefix}product`, form.type, factors);
}

export function productSum(e: Binop, form: Form, ctx: LowerCtx, walk: Walk): Expr | undefined {
  if (!ctx.joinsProducts || !isSum(e)) return undefined;
  const terms = [e.a, e.b];
  if (!terms.some((x) => holdsProduct(x, ctx.unrounded))) return undefined;
  const words = operandWalk(e, ctx, walk);
  const helper = e.bop === '+' ? 'sum' : 'difference';
  return callHelper(
    ctx,
    `${form.prefix}${helper}`,
    form.type,
    terms.map(
      (x) =>
        (typeKey(x.type) === typeKey(e.type) ? unroundedProduct(x, form, ctx, walk) : undefined) ??
        form.words(x, words),
    ),
  );
}
