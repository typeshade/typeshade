// Implements: Rule 7.4 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import type { BinOp, Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { i32T, u32T } from '../../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { abstractLiteralOf, noteIntegerContext } from '../../abstract-const.js';
import {
  foldKindless,
  foldNumericLit,
  isKindlessBitwise,
  retargetIntLitCtx,
  retractKindlessRefusal,
} from '../../lit-coerce.js';
import { constShiftAmountOutOfRange } from '../../loop-bound/const-proofs.js';
import { foldShiftAmount } from '../../loop-bound/shift-amount-fold.js';
import { shiftAmountMessage } from '../../shift-amount.js';
import { softDemands } from '../../use-inference.js';
import { pushDiag } from '../push-diag.js';
import { foldKindlessOrRefuse } from './kindless-division.js';
import { intElem, laneCount } from './operand-shapes.js';
import { bitOperandLeaf, noKindOperand, readsPastInt32 } from './operand-reads.js';

function shiftAmount(amount: Expr, node: ts.Expression): Expr {
  if (!readsPastInt32(amount)) noteIntegerContext(node, 'i32', true);
  const asked = softDemands(() => retargetIntLitCtx(amount, node, u32T));
  return intElem(asked.type) === undefined && asked.op === 'select'
    ? softDemands(() => retargetIntLitCtx(asked, node, i32T))
    : asked;
}

export function lowerShift(
  bit: BinOp,
  left: Expr,
  right: Expr,
  node: ts.BinaryExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  right = foldShiftAmount(right, scope);
  const outOfRange = constShiftAmountOutOfRange(right, scope);
  if (outOfRange !== undefined) {
    retractKindlessRefusal(right);
    pushDiag(
      diagnostics,
      sourceFile,
      node.right,
      shiftAmountMessage(outOfRange),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  left = bitOperandLeaf(left, node.left, scope);
  right = bitOperandLeaf(right, node.right, scope);
  const [l, r] = [left, right];
  const writtenTarget = noKindOperand(l, node.left);
  const lv = writtenTarget && !isKindlessBitwise(l) ? foldNumericLit(abstractLiteralOf(l) ?? l) : l;
  const targetT =
    lv.op === 'lit' && typeof lv.value === 'number' && lv.value > 2147483647 ? u32T : i32T;
  left = softDemands(() => retargetIntLitCtx(l, node.left, targetT));
  right = shiftAmount(r, node.right);
  if (writtenTarget && noKindOperand(r, node.right) && laneCount(left.type) === 1) {
    const tree: Expr = { op: 'binop', type: targetT, bop: bit, a: left, b: right };
    if (foldKindless(tree) !== undefined) {
      return foldKindlessOrRefuse(tree, node, sourceFile, diagnostics);
    }
  }
  const amountKind = intElem(right.type);
  if (amountKind === undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node.right,
      `Bitwise "${bit}" needs an i32 or u32 shift amount, got ${authorTypeText(right.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const targetKind = intElem(left.type);
  if (targetKind === undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node.left,
      `Bitwise "${bit}" needs an i32 or u32 target, got ${authorTypeText(left.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const lanes = laneCount(left.type);
  if (lanes !== laneCount(right.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Bitwise "${bit}" shifts ${authorTypeText(left.type)} by ${authorTypeText(right.type)}: a shift amount ` +
        `has the width of its target. Splat it, e.g. ${authorTypeText(left.type)} << vec${String(lanes)}u(n).`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const folded = foldNumericLit(right);
  const amountT: ShaderType = lanes === 1 ? u32T : { kind: 'vec', n: lanes, elem: 'u32' };
  const amount: Expr =
    folded.op === 'lit' && typeof folded.value === 'number' && Number.isInteger(folded.value)
      ? { op: 'lit', type: u32T, value: folded.value }
      : amountKind === 'i32'
        ? lanes === 1
          ? { op: 'call', type: u32T, fn: 'u32', args: [right] }
          : { op: 'construct', type: amountT, args: [right] }
        : right;
  const shifted: Expr = { op: 'binop', type: left.type, bop: bit, a: left, b: amount };
  if (!writtenTarget || lanes !== 1) return shifted;
  return foldKindlessOrRefuse(shifted, node, sourceFile, diagnostics);
}
