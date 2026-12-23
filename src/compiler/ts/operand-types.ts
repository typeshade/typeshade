import type { BinOp } from '../../core/ir/nodes.js';
import { isF64, isScalar, isVec, isVec64, type ShaderType } from '../../core/ir/types.js';
import { columnTypeOf } from '../../core/ir/types/column-type.js';
import { logicalTypeKey as typeKey } from './optional.js';

const BROADCAST_OPS: ReadonlySet<BinOp> = new Set<BinOp>(['+', '-', '*', '/', '%']);

export function arithmeticOf(op: string): BinOp | undefined {
  return [...BROADCAST_OPS].find((bop) => op === bop || op === `${bop}=`);
}

export function broadcastResultType(
  left: ShaderType,
  right: ShaderType,
  bop: BinOp,
): ShaderType | undefined {
  if (!BROADCAST_OPS.has(bop)) return undefined;
  const [vec, other] = isVec(left) || isVec64(left) ? [left, right] : [right, left];
  if (isVec(vec)) return isScalar(other) && other.scalar === vec.elem ? vec : undefined;
  if (isVec64(vec)) {
    return isF64(other) || (isScalar(other) && other.scalar === 'f32') ? vec : undefined;
  }
  return undefined;
}

type Matrix = Extract<ShaderType, { kind: 'mat' }>;

const rowTypeOf = (m: Matrix): ShaderType => columnTypeOf({ ...m, cols: m.rows, rows: m.cols });

const scales = (scalar: ShaderType, m: Matrix): boolean =>
  typeKey(scalar) === m.elem || (m.elem === 'f64' && typeKey(scalar) === 'f32');

export function productType(left: ShaderType, right: ShaderType): ShaderType | undefined {
  if (left.kind === 'mat' && right.kind === 'mat') {
    const meets = left.elem === right.elem && left.cols === right.rows;
    return meets ? { ...left, cols: right.cols } : undefined;
  }
  if (left.kind === 'mat') {
    if (typeKey(right) === typeKey(rowTypeOf(left))) return columnTypeOf(left);
    return scales(right, left) ? left : undefined;
  }
  if (right.kind === 'mat') {
    if (typeKey(left) === typeKey(columnTypeOf(right))) return rowTypeOf(right);
    return scales(left, right) ? right : undefined;
  }
  return undefined;
}

export function operatorType(
  op: BinOp,
  left: ShaderType,
  right: ShaderType,
): ShaderType | undefined {
  if (typeKey(left) === typeKey(right) && (left.kind !== 'mat' || op === '+' || op === '-')) {
    return left;
  }
  return (
    broadcastResultType(left, right, op) ?? (op === '*' ? productType(left, right) : undefined)
  );
}
