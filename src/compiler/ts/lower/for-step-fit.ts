import type { BinaryExpression, Expression, SourceFile } from 'typescript/ast';
import type { BinOp, Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { fitsTarget, isIntScalar } from '../lit-coerce.js';
import { compoundMismatch } from '../compound-mismatch.js';
import { logicalTypeKey as typeKey } from '../optional.js';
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
  const writtenWhole =
    folded !== undefined &&
    !writtenType &&
    !(isIntScalar(counterType) && Number.isInteger(folded) && writesFloatLiteral(step.by));
  const fits =
    typeKey(rhs.type) === typeKey(counterType) || (typeKey(rhs.type) === 'f32' && writtenWhole);
  const mismatch = fits ? undefined : compoundMismatch(bop, counterType, rhs.type);
  if (mismatch !== undefined) {
    pushDiag(diagnostics, sourceFile, at, mismatch, TS_CODES.TYPE_MISMATCH);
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
