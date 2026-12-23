import type { BinaryExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { isF64, isScalar } from '../../../../core/ir/types.js';
import { withIntegerExponent } from '../../../../core/ir/written-power.js';
import { constantExponentOfRunTimeBase } from '../../loop-bound/const-proofs.js';
import type { LoweringScope } from '../../context.js';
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

function asOneType(base: Expr, exponent: Expr): string | undefined {
  const sides = [base, exponent];
  const doubles = sides.some((e) => holdsDoubles(e.type));
  const number = doubles ? 'f64' : 'f32';
  if (sides.every(isLane)) return `cast both, e.g. ${number}(a) ** ${number}(b)`;
  const [size, ...others] = new Set(sides.filter((e) => !isLane(e)).map(lanes));
  if (size === undefined || others.length > 0) return undefined;
  const vector = `vec${String(size)}${doubles ? 'f64' : ''}`;
  const splat = (lane: Expr, value: string): string =>
    `${vector}(${typeKey(lane.type) === number ? value : `${number}(x)`})`;
  const lane = sides.find(isLane);
  if (
    lane !== undefined &&
    sides.some((e) => typeKey(e.type) === `vec${String(size)}<${number}>`)
  ) {
    return lane === base
      ? `splat the base, e.g. ${splat(lane, '2.')} ** v`
      : `splat the exponent, e.g. v ** ${splat(lane, '2.')}`;
  }
  const cast = (e: Expr, name: string): string =>
    isLane(e) ? splat(e, 'x') : `${vector}(${name})`;
  return `cast both, e.g. ${cast(base, 'v')} ** ${cast(exponent, 'w')}`;
}

function asFloats(side: Expr): string {
  const size = lanes(side);
  if (size === undefined && !isLane(side)) return 'scalars and vectors only';
  const cast = size === undefined ? 'f32' : `vec${String(size)}`;
  return `values only; cast first, e.g. ${cast}(a) ** ${cast}(b)`;
}

export function lowerPower(
  writtenBase: Expr,
  writtenExponent: Expr,
  node: BinaryExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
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
        `${asFloats(left)}.`,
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
  return withIntegerExponent(call, constantExponentOfRunTimeBase(left, right, scope));
}
