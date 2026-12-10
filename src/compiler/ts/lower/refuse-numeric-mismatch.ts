import type ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import { TS_CODES } from '../codes.js';
import { isIntScalar, reportIntLitRange } from '../lit-coerce.js';
import { numericMismatch } from '../numeric.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import type { TsCompilerDiagnostic } from '../source-file.js';
import { pushDiag } from './push-diag.js';

function refusePastRange(
  written: Expr,
  writtenNode: ts.Expression,
  peer: Expr,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (typeKey(written.type) !== 'f32' || !isIntScalar(peer.type)) return false;
  return reportIntLitRange(written, writtenNode, peer.type, sourceFile, diagnostics) !== undefined;
}

export function refuseNumericMismatch(
  op: string,
  left: Expr,
  right: Expr,
  at: ts.BinaryExpression,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (refusePastRange(left, at.left, right, sourceFile, diagnostics)) return;
  if (refusePastRange(right, at.right, left, sourceFile, diagnostics)) return;
  pushDiag(
    diagnostics,
    sourceFile,
    at,
    numericMismatch(op, left.type, right.type),
    TS_CODES.TYPE_MISMATCH,
  );
}
