import type { ShaderType } from '../../../../core/ir/types.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';
import type { InferredValue } from '../../use-inference.js';
import { foldsExactly } from '../../loop-bound/float-exact.js';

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
  c: { readonly type: ShaderType; readonly valueExpr?: Expr | undefined },
  scope: LoweringScope,
): {
  readonly valueExpr?: Expr;
  readonly inferred?: InferredValue;
  readonly isOneNumber?: boolean;
} {
  if (c.type.kind === 'scalar') {
    return { isOneNumber: c.valueExpr === undefined || foldsExactly(c.valueExpr, scope) };
  }
  if (c.valueExpr === undefined) return {};
  return { valueExpr: c.valueExpr, ...listBinding(c.valueExpr) };
}
