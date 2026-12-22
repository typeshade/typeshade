import ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import { TS_CODES } from '../codes.js';
import {
  isIntScalar,
  isKindlessBitwise,
  outOfRangeIntLit,
  reportIntLitRange,
} from '../lit-coerce.js';
import { intLiteralRangeMessage } from '../int-range.js';
import { numericMismatch } from '../numeric.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import type { TsCompilerDiagnostic } from '../source-file.js';
import { typeAsWritten } from '../widen-to-double.js';
import { skipParens } from './expression/parentheses.js';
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

export function refuseLiteralPastPeer(
  left: Expr,
  leftNode: ts.Expression,
  right: Expr,
  rightNode: ts.Expression,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  return (
    refusePastRange(left, leftNode, right, sourceFile, diagnostics) ||
    refusePastRange(right, rightNode, left, sourceFile, diagnostics)
  );
}

export function refuseNumericMismatch(
  op: string,
  left: Expr,
  right: Expr,
  at: ts.BinaryExpression,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (refuseLiteralPastPeer(left, at.left, right, at.right, sourceFile, diagnostics)) return;
  pushDiag(
    diagnostics,
    sourceFile,
    at,
    numericMismatch(op, typeAsWritten(left), typeAsWritten(right)),
    TS_CODES.TYPE_MISMATCH,
  );
}

const ARITHMETIC_FOLDS = new Set([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.SlashToken,
  ts.SyntaxKind.PercentToken,
]);

function isArithmeticFold(node: ts.Expression): boolean {
  const inner = skipParens(node);
  return ts.isBinaryExpression(inner) && ARITHMETIC_FOLDS.has(inner.operatorToken.kind);
}

export function refuseKindlessPastTypedPeer(
  left: Expr,
  leftNode: ts.Expression,
  right: Expr,
  rightNode: ts.Expression,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  for (const [written, node, peer] of [
    [left, leftNode, right],
    [right, rightNode, left],
  ] as const) {
    if (!isKindlessBitwise(written) || isKindlessBitwise(peer) || !isIntScalar(peer.type)) continue;
    if (!isArithmeticFold(node)) continue;
    const bad = outOfRangeIntLit(written, node, peer.type);
    if (bad === undefined) continue;
    pushDiag(
      diagnostics,
      sourceFile,
      bad.node,
      intLiteralRangeMessage(bad.value, peer.type),
      TS_CODES.TYPE_MISMATCH,
    );
    return true;
  }
  return false;
}
