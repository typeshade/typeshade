import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { inferredOfExpr } from '../use-inference.js';
import { f32OriginOf, markChosenBinding } from '../chosen-f32/origin.js';

export function defineLoopElement(
  scope: LoweringScope,
  name: string,
  type: ShaderType,
  mutable: boolean,
  array: Expr,
): ReturnType<LoweringScope['define']> {
  const list = inferredOfExpr(array);
  const element = scope.define({
    kind: 'local',
    name,
    type,
    mutable,
    ...(list?.list !== undefined ? { inferred: list } : {}),
  });
  if (f32OriginOf(array, scope) === 'chosen') markChosenBinding(element);
  return element;
}
