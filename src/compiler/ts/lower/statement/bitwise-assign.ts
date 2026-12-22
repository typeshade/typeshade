import { readsPastInt32 } from '../expression/operand-reads.js';
import { noteDemand, noteIntegerUse } from '../../use-inference.js';
import {
  abstractLiteralOf,
  abstractTreeOf,
  noteIntegerRead,
  refuseTwoReadings,
  twoReadingsOf,
} from '../../abstract-const.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { takesIntLiteral } from '../written-type.js';
import ts from 'typescript';
import { shiftAmountMessage } from '../../shift-amount.js';
import type { BinOp, Stmt } from '../../../../core/ir/nodes.js';
import { u32T } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { LoweringScope, authorTypeText } from '../../context.js';
import { finishAccessorWrite, lowerAccessorTarget, refuseReadonlyWrite } from '../class-access.js';
import type { AccessorTarget } from '../class-access/accessor-target.js';
import { numericMismatch } from '../../numeric.js';
import {
  fitsTarget,
  isKindlessBitwise,
  markReadingsWith,
  readingsOf,
  intLiteralRangeMessage,
  retargetIntLitCtx,
  outOfRangeIntLit,
  reportIntLitRange,
} from '../../lit-coerce.js';
import { lowerExpression } from '../expression.js';
import { foldNumericLit } from '../../lit-coerce.js';
import { constShiftAmountOutOfRange } from '../../loop-bound/const-proofs.js';
import { foldShiftAmount } from '../../loop-bound/shift-amount-fold.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';
import { lowerLValue } from './lvalue.js';
import { undecidedTarget } from './undecided-target.js';

export function bitwiseAssignOp(kind: ts.SyntaxKind): BinOp | undefined {
  switch (kind) {
    case ts.SyntaxKind.AmpersandEqualsToken:
      return '&';
    case ts.SyntaxKind.BarEqualsToken:
      return '|';
    case ts.SyntaxKind.CaretEqualsToken:
      return '^';
    case ts.SyntaxKind.LessThanLessThanEqualsToken:
      return '<<';
    case ts.SyntaxKind.GreaterThanGreaterThanEqualsToken:
      return '>>';
    default:
      return undefined;
  }
}

export function lowerBitwiseAssignOp(
  left: ts.Expression,
  bop: BinOp,
  right: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  const accessor = lowerAccessorTarget(left, true, sourceFile, scope, diagnostics);
  if (accessor === undefined) return undefined;
  return finishAccessorWrite(
    lowerBitwiseAssignOpTo(accessor, left, bop, right, sourceFile, scope, diagnostics),
    accessor,
  );
}

function lowerBitwiseAssignOpTo(
  accessor: AccessorTarget | 'not-an-accessor',
  left: ts.Expression,
  bop: BinOp,
  right: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  const target =
    accessor === 'not-an-accessor'
      ? lowerLValue(left, sourceFile, scope, diagnostics, false, true)
      : accessor.read;
  if (!target) return undefined;
  if (
    accessor === 'not-an-accessor' &&
    refuseReadonlyWrite(target, left, sourceFile, scope, diagnostics)
  ) {
    return undefined;
  }
  const k = typeKey(target.type);
  if (k !== 'i32' && k !== 'u32') {
    noteIntegerUse(undecidedTarget(left, scope, target));
    pushDiag(
      diagnostics,
      sourceFile,
      left,
      `Bitwise "${bop}=" needs an i32 or u32 target, got ${authorTypeText(target.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  let value = lowerExpression(right, sourceFile, scope, diagnostics);
  if (!value) return undefined;
  if (target.op === 'varref' && bop !== '>>') {
    markReadingsWith(
      scope.resolveIr(target.name),
      readingsOf(value, (n) => scope.resolveIr(n)) ?? twoReadingsOf(right),
    );
  }
  if (bop === '>>') {
    const readings = readingsOf(target, (n) => scope.resolveIr(n)) ?? twoReadingsOf(left);
    if (readings !== undefined) {
      refuseTwoReadings(sourceFile, diagnostics, {
        node: left,
        operation: left.parent,
        operator: '>>=',
        readings,
        target: true,
      });
      return undefined;
    }
  }
  if (isKindlessBitwise(value)) {
    const kind = bop === '<<' || bop === '>>' ? u32T : target.type;
    value = retargetIntLitCtx(value, right, kind);
    const past = bop === '<<' || bop === '>>' ? outOfRangeIntLit(value, right, kind) : undefined;
    if (past !== undefined) {
      value = { op: 'lit', type: u32T, value: past.value & 31 };
    } else if (reportIntLitRange(value, right, kind, sourceFile, diagnostics)) return undefined;
  }
  const isShift = bop === '<<' || bop === '>>';
  const want = isShift ? u32T : target.type;
  if (value.op === 'select') {
    value = retargetIntLitCtx(value, right, want);
    if (!isShift && reportIntLitRange(value, right, want, sourceFile, diagnostics))
      return undefined;
  }
  const folded = foldNumericLit(
    abstractTreeOf(right)?.integerWritten === true ? (abstractLiteralOf(value) ?? value) : value,
  );
  if (takesIntLiteral(folded, right)) {
    if (folded !== value) noteIntegerRead(right, typeKey(want) === 'u32' ? 'u32' : 'i32');
    if (folded.value < 0 && !isShift && typeKey(want) === 'u32') {
      pushDiag(
        diagnostics,
        sourceFile,
        right,
        `Bitwise "${bop}=" on a u32 target needs a non-negative value, got ${String(folded.value)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    if (!isShift && !fitsTarget(folded.value, want)) {
      pushDiag(
        diagnostics,
        sourceFile,
        right,
        intLiteralRangeMessage(folded.value, want),
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    value = { op: 'lit', type: want, value: folded.value };
  }
  if (isShift) {
    noteDemand(value, readsPastInt32(value) ? u32T : 'int');
    value = foldShiftAmount(value, scope);
  }
  const amount = isShift ? constShiftAmountOutOfRange(value, scope) : undefined;
  if (amount !== undefined) {
    pushDiag(diagnostics, sourceFile, right, shiftAmountMessage(amount), TS_CODES.TYPE_MISMATCH);
    return undefined;
  }
  if (isShift && typeKey(value.type) === 'i32') {
    value = { op: 'call', type: u32T, fn: 'u32', args: [value] };
  }
  if (typeKey(value.type) !== typeKey(want)) {
    pushDiag(
      diagnostics,
      sourceFile,
      right,
      isShift
        ? `Bitwise "${bop}=" needs an i32 or u32 shift amount, got ${authorTypeText(value.type)}.`
        : numericMismatch(`${bop}=`, target.type, value.type),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return { s: 'assignOp', target, bop, expr: value };
}
