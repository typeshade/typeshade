import type { BinaryExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { withIntegerExponent } from '../../../../core/ir/written-power.js';
import { constantExponentOfRunTimeBase } from '../../loop-bound/const-proofs.js';
import type { LoweringScope } from '../../context.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { authorTypeText } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';
import { isFloatPowOperand } from './operand-shapes.js';

export function lowerPower(
  left: Expr,
  right: Expr,
  node: BinaryExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (typeKey(left.type) !== typeKey(right.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Type mismatch: cannot ** ${authorTypeText(left.type)} and ${authorTypeText(right.type)}. ` +
        '** is pow(a, b), which takes two values of one type; ' +
        'splat the exponent, e.g. v ** vec3(2.).',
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
  return withIntegerExponent(call, constantExponentOfRunTimeBase(left, right, scope));
}
