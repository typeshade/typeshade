import { SyntaxKind } from 'typescript/ast';
import type { Expression, SourceFile } from 'typescript/ast';
import { isBinaryExpression } from 'typescript/ast/is';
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
import { isLiteralOne } from '../abstract-const/literal-one.js';
import type { BinaryParts } from './expression/binary-parts.js';

function refusePastRange(
  written: Expr,
  writtenNode: Expression,
  peer: Expr,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (typeKey(written.type) !== 'f32' || !isIntScalar(peer.type)) return false;
  return reportIntLitRange(written, writtenNode, peer.type, sourceFile, diagnostics) !== undefined;
}

export function refuseLiteralPastPeer(
  left: Expr,
  leftNode: Expression,
  right: Expr,
  rightNode: Expression,
  sourceFile: SourceFile,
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
  at: BinaryParts,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const pastPeer = isLiteralOne(at.right)
    ? refusePastRange(left, at.left, right, sourceFile, diagnostics)
    : refuseLiteralPastPeer(left, at.left, right, at.right, sourceFile, diagnostics);
  if (pastPeer) return;
  pushDiag(
    diagnostics,
    sourceFile,
    at.site,
    numericMismatch(op, typeAsWritten(left), typeAsWritten(right)),
    TS_CODES.TYPE_MISMATCH,
  );
}

const ARITHMETIC_FOLDS = new Set([
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.AsteriskToken,
  SyntaxKind.SlashToken,
  SyntaxKind.PercentToken,
]);

function isArithmeticFold(node: Expression): boolean {
  const inner = skipParens(node);
  return isBinaryExpression(inner) && ARITHMETIC_FOLDS.has(inner.operatorToken.kind);
}

export function refuseKindlessPastTypedPeer(
  left: Expr,
  leftNode: Expression,
  right: Expr,
  rightNode: Expression,
  sourceFile: SourceFile,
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
