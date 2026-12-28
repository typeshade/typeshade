import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { presentFlagOf } from '../../optional.js';
import { readsOnce } from './operands.js';

export function objectInPlace(receiver: Expr, inner: ShaderType): Expr | undefined {
  if (receiver.op !== 'construct' || (inner.kind !== 'array' && inner.kind !== 'struct'))
    return undefined;
  const [value, flag] = receiver.args;
  return value !== undefined && flag !== undefined && readsOnce(value) && readsOnce(flag)
    ? value
    : undefined;
}

export const flagOf = (receiver: Expr): Expr =>
  receiver.op === 'construct' ? receiver.args[1]! : presentFlagOf(receiver);
