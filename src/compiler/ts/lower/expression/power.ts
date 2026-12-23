import type { BinaryExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { isF64, isScalar, isVec64 } from '../../../../core/ir/types.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { authorTypeText } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import { holdsDoubles, widenBesideScalarDouble } from '../../widen-to-double.js';
import { pushDiag } from '../push-diag.js';
import { isFloatPowOperand } from './operand-shapes.js';

const lanes = ({ type }: Expr): number | undefined =>
  type.kind === 'vec' || type.kind === 'vec64' ? type.n : undefined;

const isLane = ({ type }: Expr): boolean => isScalar(type) || isF64(type);

const splatted = (side: 'base' | 'exponent', splat: string): string =>
  `splat the ${side}, e.g. ${side === 'base' ? `${splat} ** v` : `v ** ${splat}`}`;

function asDoubles(base: Expr, exponent: Expr): string | undefined {
  const sides = [base, exponent];
  if (sides.every(isLane)) return 'cast both, e.g. f64(a) ** f64(b)';
  const [size, ...others] = new Set(sides.filter((e) => !isLane(e)).map(lanes));
  if (size === undefined || others.length > 0) return undefined;
  const vector = `vec${String(size)}f64`;
  const lane = sides.find(isLane);
  if (lane === undefined || !sides.some((e) => isVec64(e.type))) {
    return `cast both, e.g. ${vector}(v) ** ${vector}(w)`;
  }
  const splat = `${vector}(${isF64(lane.type) ? '2.' : 'f64(x)'})`;
  return splatted(lane === base ? 'base' : 'exponent', splat);
}

function asOneType(base: Expr, exponent: Expr): string | undefined {
  const sides = [base, exponent];
  if (sides.some((e) => holdsDoubles(e.type))) return asDoubles(base, exponent);
  if (sides.every(isLane)) return 'cast both, e.g. f32(a) ** f32(b)';
  if (!sides.every((e) => isLane(e) || lanes(e) !== undefined)) return undefined;
  return splatted(isLane(base) ? 'base' : 'exponent', 'vec3(2.)');
}

export function lowerPower(
  writtenBase: Expr,
  writtenExponent: Expr,
  node: BinaryExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const [left, right] = widenBesideScalarDouble(writtenBase, writtenExponent);
  if (typeKey(left.type) !== typeKey(right.type)) {
    const remedy = asOneType(left, right);
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Type mismatch: cannot ** ${authorTypeText(left.type)} and ${authorTypeText(right.type)}. ` +
        `** is pow(a, b), which takes two values of one type${remedy === undefined ? '' : `; ${remedy}`}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (!isFloatPowOperand(left.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Cannot ** ${authorTypeText(left.type)}. ** is pow(a, b), which takes floating-point ` +
        'values only; cast first, e.g. f32(a) ** f32(b).',
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const call: Expr & { op: 'call' } = {
    op: 'call',
    type: left.type,
    fn: 'pow',
    args: [left, right],
  };
  return call;
}
