import type { BinOp } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { authorTypeText } from './context.js';
import { numericMismatch } from './numeric.js';
import { broadcastResultType } from './operand-types.js';
import { logicalTypeKey as typeKey } from './optional.js';

export function compoundMismatch(
  bop: BinOp,
  target: ShaderType,
  value: ShaderType,
): string | undefined {
  const result = broadcastResultType(target, value, bop);
  if (result === undefined) return numericMismatch(`${bop}=`, target, value);
  if (typeKey(result) === typeKey(target)) return undefined;
  const [place, made] = [authorTypeText(target), authorTypeText(result)];
  return (
    `Type mismatch: cannot ${bop}= ${place} and ${authorTypeText(value)}. ` +
    `The result would be ${made}, which does not fit the ${place} ` +
    `target; assign it to a vector, or reduce the vector to a scalar first.`
  );
}
