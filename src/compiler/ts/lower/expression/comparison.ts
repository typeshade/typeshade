import type { BinaryExpression, SourceFile } from 'typescript/ast';
import type { CmpOp, Expr } from '../../../../core/ir/nodes.js';
import { boolT, isVec64 } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { isFunctionValue } from '../../function-values/registry.js';
import { differ, sameFunction } from '../../function-values/identity/equality.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { widenBesideScalarDouble } from '../../widen-to-double.js';
import { refuseOperatorKind } from '../operator-kinds.js';
import { pushDiag } from '../push-diag.js';
import { refuseNumericMismatch } from '../refuse-numeric-mismatch.js';
import type { BinaryParts } from './binary-parts.js';
import { compareExactly } from './float-comparison.js';

export function lowerComparison(
  cmp: CmpOp,
  writtenLeft: Expr,
  writtenRight: Expr,
  parts: BinaryParts,
  node: BinaryExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (isFunctionValue(writtenLeft.type) && isFunctionValue(writtenRight.type)) {
    if (cmp === '==' || cmp === '!=') {
      const same = sameFunction(node, writtenLeft, writtenRight, sourceFile, scope, diagnostics);
      return same && cmp === '!=' ? differ(same) : same;
    }
  }
  const [left, right] = widenBesideScalarDouble(writtenLeft, writtenRight);
  if (typeKey(left.type) === 'f32' && typeKey(right.type) === 'f32') {
    const operands = [[left, node.left] as const, [right, node.right] as const];
    const exact = compareExactly(cmp, node, operands, sourceFile, scope);
    if (exact !== undefined) return exact;
  }
  if (typeKey(left.type) !== typeKey(right.type)) {
    refuseNumericMismatch('compare', left, right, parts, sourceFile, diagnostics);
    return undefined;
  }
  if (left.type.kind === 'vec' || isVec64(left.type)) {
    if (left.type.kind === 'vec' && left.type.elem === 'bool' && cmp !== '==' && cmp !== '!=') {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `"${cmp}" has no meaning on ${authorTypeText(left.type)}: compare bool vectors with === or !==, or reduce them with any() or all().`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    return {
      op: 'compare',
      type: { kind: 'vec', n: left.type.n, elem: 'bool' },
      cop: cmp,
      a: left,
      b: right,
    };
  }
  if (
    refuseOperatorKind(
      node.operatorToken.getText(sourceFile),
      left.type,
      node,
      sourceFile,
      diagnostics,
    )
  ) {
    return undefined;
  }
  return { op: 'compare', type: boolT, cop: cmp, a: left, b: right };
}
