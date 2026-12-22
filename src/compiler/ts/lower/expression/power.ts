import type { BinaryExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { authorTypeText } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import { holdsDoubles, widenBesideScalarDouble } from '../../widen-to-double.js';
import { pushDiag } from '../push-diag.js';
import { isFloatPowOperand } from './operand-shapes.js';

const lanes = ({ type }: Expr): number | undefined =>
  type.kind === 'vec' || type.kind === 'vec64' ? type.n : undefined;

function asOneType(base: Expr, exponent: Expr): string {
  const doubles = [base, exponent].some((e) => holdsDoubles(e.type));
  if (lanes(base) === undefined && lanes(exponent) === undefined) {
    const cast = doubles ? 'f64' : 'f32';
    return `cast both, e.g. ${cast}(a) ** ${cast}(b)`;
  }
  if (doubles && base.type.kind !== exponent.type.kind && lanes(base) === lanes(exponent)) {
    const cast = `vec${String(lanes(base))}f64`;
    return `cast both, e.g. ${cast}(v) ** ${cast}(w)`;
  }
  const splat = doubles ? 'vec3f64(2.)' : 'vec3(2.)';
  return lanes(base) !== undefined
    ? `splat the exponent, e.g. v ** ${splat}`
    : `splat the base, e.g. ${splat} ** v`;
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
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Type mismatch: cannot ** ${authorTypeText(left.type)} and ${authorTypeText(right.type)}. ` +
        `** is pow(a, b), which takes two values of one type; ${asOneType(left, right)}.`,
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
