import type { BinaryExpression, Expression, SourceFile } from 'typescript/ast';
import type { BinOp, Expr } from '../../../../core/ir/nodes.js';
import { i32T, u32T } from '../../../../core/ir/types.js';
import { abstractLiteralOf } from '../../abstract-const.js';
import { TS_CODES } from '../../codes.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import {
  foldKindless,
  foldNumericLit,
  isKindlessBitwise,
  retargetIntLitCtx,
} from '../../lit-coerce.js';
import { foldConstNumber } from '../../loop-bound/fold-const.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { noteDemand, softDemands } from '../../use-inference.js';
import { refuseOperatorKind } from '../operator-kinds.js';
import { pushDiag } from '../push-diag.js';
import { refuseKindlessPastTypedPeer, refuseNumericMismatch } from '../refuse-numeric-mismatch.js';
import { binaryPartsOf } from './binary-parts.js';
import { isFloatBitOperand, refuseBitwiseFloat } from './bitwise-float.js';
import { foldKindlessOrRefuse } from './kindless-division.js';
import { bitOperandLeaf, integerOperand, pair, writtenIntegerOperand } from './operand-reads.js';
import { intElem, isWholeF32Pair } from './operand-shapes.js';
import { lowerShift } from './shift.js';

export function lowerBitwise(
  bit: BinOp,
  leftRead: Expr,
  rightRead: Expr,
  node: BinaryExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const parts = binaryPartsOf(node, sourceFile);
  let left = leftRead;
  let right = rightRead;
  {
    const [l0, r0] = [left, right];
    left = integerOperand(left, node.left);
    right = integerOperand(right, node.right);
    if (left !== l0 || right !== r0) [left, right] = pair(left, right, node.left, node.right);
  }
  if (bit === '<<' || bit === '>>')
    return lowerShift(bit, left, right, node, sourceFile, scope, diagnostics);
  const valueOf = (e: Expr): number | undefined => {
    const lit = foldNumericLit(abstractLiteralOf(e) ?? e);
    if (lit.op === 'lit' && typeof lit.value === 'number') return lit.value;
    return foldConstNumber(e, scope);
  };
  const kindless = (peer: Expr): 'int' | 'u32' => {
    const v = valueOf(peer);
    return v !== undefined && v > 2147483647 ? 'u32' : 'int';
  };
  left = bitOperandLeaf(left, node.left, scope);
  right = bitOperandLeaf(right, node.right, scope);
  const leftKindless = isKindlessBitwise(left);
  const rightKindless = isKindlessBitwise(right);
  const noKind = (e: Expr, n: Expression, peerKindless: boolean): boolean =>
    isKindlessBitwise(e) ||
    (writtenIntegerOperand(n) && (intElem(e.type) === undefined || peerKindless));
  let kindlessPair = false;
  if (noKind(left, node.left, rightKindless) && noKind(right, node.right, leftKindless)) {
    const [lv, rv] = [valueOf(left), valueOf(right)];
    const big = [
      [lv, left],
      [rv, right],
    ]
      .filter(([, e]) => !isKindlessBitwise(e as Expr))
      .map(([v]) => v as number | undefined)
      .find((v) => v !== undefined && v > 2147483647);
    const negative = [
      [lv, node.left],
      [rv, node.right],
    ].find(([v]) => v !== undefined && (v as number) < 0);
    if (big !== undefined && negative !== undefined) {
      const v = negative[0] as number;
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `Bitwise "${bit}" has no integer type for ${String(big)} and ${String(v)}: ` +
          `${String(big)} is a u32, and a u32 does not hold ${String(v)}. Write ` +
          `${String(v)} as its u32 bits, ${String(v >>> 0)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    const kind = big !== undefined ? u32T : i32T;
    const [l, r] = [left, right];
    left = softDemands(() => retargetIntLitCtx(l, node.left, kind));
    right = softDemands(() => retargetIntLitCtx(r, node.right, kind));
    const tree: Expr = { op: 'binop', type: kind, bop: bit, a: left, b: right };
    if (foldKindless(tree) !== undefined) {
      return foldKindlessOrRefuse(tree, node, sourceFile, diagnostics);
    }
    kindlessPair = true;
  }
  if (
    !kindlessPair &&
    refuseKindlessPastTypedPeer(left, node.left, right, node.right, sourceFile, diagnostics)
  )
    return undefined;
  noteDemand(left, intElem(right.type) === undefined ? kindless(right) : right.type);
  noteDemand(right, intElem(left.type) === undefined ? kindless(left) : left.type);
  const float = [left.type, right.type].find(isFloatBitOperand);
  if (float !== undefined && !isWholeF32Pair(left, right, scope)) {
    refuseBitwiseFloat(bit, float, left, right, node, sourceFile, diagnostics);
    return undefined;
  }
  if (typeKey(left.type) !== typeKey(right.type)) {
    refuseNumericMismatch('bitwise', left, right, parts, sourceFile, diagnostics);
    return undefined;
  }
  if (refuseOperatorKind(bit, left.type, node, sourceFile, diagnostics)) return undefined;
  const result: Expr = { op: 'binop', type: left.type, bop: bit, a: left, b: right };
  return kindlessPair ? foldKindlessOrRefuse(result, node, sourceFile, diagnostics) : result;
}
