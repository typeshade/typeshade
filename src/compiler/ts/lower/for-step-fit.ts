import type { BinaryExpression, Expression, SourceFile } from 'typescript/ast';
import type { BinOp, Expr } from '../../../core/ir/nodes.js';
import { isScalar, type ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { fitsTarget, isIntScalar } from '../lit-coerce.js';
import { numericMismatch } from '../numeric.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { originOf } from '../abstract-const.js';
import type { TsCompilerDiagnostic } from '../source-file.js';
import { pushDiag } from './push-diag.js';
import { writesFloatLiteral } from './written-type.js';

export function refuseStepThatDoesNotFit(
  at: BinaryExpression,
  step: { readonly bop: BinOp; readonly by: Expression },
  counterType: ShaderType,
  rhs: Expr,
  folded: number | undefined,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const { bop } = step;
  const counter = at.left.getText(sourceFile);
  const writtenType =
    originOf(
      step.by,
      (callee) => scope.resolveCallee(callee) === undefined && scope.resolve(callee) === undefined,
    ) === undefined;
  const mismatched =
    isScalar(counterType) &&
    isScalar(rhs.type) &&
    counterType.scalar !== rhs.type.scalar &&
    (folded === undefined ||
      writtenType ||
      rhs.type.scalar !== 'f32' ||
      (isIntScalar(counterType) && Number.isInteger(folded) && writesFloatLiteral(step.by)));
  if (mismatched) {
    pushDiag(
      diagnostics,
      sourceFile,
      at,
      numericMismatch(`${bop}=`, counterType, rhs.type),
      TS_CODES.TYPE_MISMATCH,
    );
    return true;
  }
  if (folded === undefined) return false;
  if (!isIntScalar(counterType) || fitsTarget(folded, counterType)) return false;
  pushDiag(
    diagnostics,
    sourceFile,
    at,
    `for step "${counter} ${bop}= ${String(folded)}" does not fit "${counter}", ` +
      `which is ${authorTypeText(counterType)}: ${String(folded)} ` +
      `${Number.isInteger(folded) ? 'is outside its range' : 'is not a whole number'}.`,
    TS_CODES.TYPE_MISMATCH,
  );
  return true;
}
