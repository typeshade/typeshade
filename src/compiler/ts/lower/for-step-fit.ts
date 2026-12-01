import type ts from 'typescript';
import type { BinOp, Expr } from '../../../core/ir/nodes.js';
import { isScalar, type ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { fitsTarget, isIntScalar } from '../lit-coerce.js';
import { numericMismatch } from '../numeric.js';
import { authorTypeText } from '../context.js';
import type { TsCompilerDiagnostic } from '../source-file.js';
import { pushDiag } from './push-diag.js';

export function refuseStepThatDoesNotFit(
  at: ts.Node,
  counter: string,
  bop: BinOp,
  counterType: ShaderType,
  step: Expr,
  folded: number | undefined,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const mismatched =
    isScalar(counterType) &&
    isScalar(step.type) &&
    counterType.scalar !== step.type.scalar &&
    (folded === undefined || step.type.scalar !== 'f32');
  if (mismatched) {
    pushDiag(
      diagnostics,
      sourceFile,
      at,
      numericMismatch(`${bop}=`, counterType, step.type),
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
