import type { Expr } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';
import type { InferredValue } from '../../use-inference.js';
import { moduleScalarValue } from '../../index-bound.js';
import { emittedNumber, oneNumber, type OneNumber } from '../../loop-bound/float-exact.js';

const listValues = new WeakMap<Expr, InferredValue>();

export function recordListValue(init: Expr, value: InferredValue): void {
  listValues.set(init, value);
}

export function listValueOf(init: Expr | undefined): InferredValue | undefined {
  return init === undefined ? undefined : listValues.get(init);
}

export function listBinding(init: Expr): { readonly inferred?: InferredValue } {
  const inferred = listValueOf(init);
  return inferred === undefined ? {} : { inferred };
}

export function valueExprBinding(
  c: Parameters<typeof moduleScalarValue>[0] & { readonly valueExpr?: Expr | undefined },
  scope: LoweringScope,
): {
  readonly valueExpr?: Expr;
  readonly inferred?: InferredValue;
  readonly oneNumber?: OneNumber | undefined;
} {
  if (c.type.kind === 'scalar') {
    if (c.valueExpr !== undefined) return { oneNumber: oneNumber(c.valueExpr, scope) };
    const value = moduleScalarValue(c);
    return { oneNumber: typeof value === 'number' ? emittedNumber(c.type, value) : undefined };
  }
  if (c.valueExpr === undefined) return {};
  return { valueExpr: c.valueExpr, ...listBinding(c.valueExpr) };
}
