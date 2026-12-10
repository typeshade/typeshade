import type ts from 'typescript';
import type { Expr } from '../../../../core/ir/nodes.js';
import { i32T, u32T } from '../../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { foldNumericLit, retargetIntLitCtx } from '../../lit-coerce.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { noteDemand, softDemands } from '../../use-inference.js';
import { pushDiag } from '../push-diag.js';
import { foldKindlessOrRefuse } from './kindless-division.js';
import { bitOperandLeaf, integerOperand, noKindOperand } from './operand-reads.js';

export function lowerBitwiseNot(
  operand: Expr,
  node: ts.PrefixUnaryExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  noteDemand(operand, 'int');
  operand = bitOperandLeaf(integerOperand(operand, node.operand), node.operand, scope);
  let written: Expr | undefined;
  if (noKindOperand(operand, node.operand)) {
    const lit = foldNumericLit(operand);
    const kind =
      lit.op === 'lit' && typeof lit.value === 'number' && lit.value > 2147483647 ? u32T : i32T;
    const lowered = (written = operand);
    operand = softDemands(() => retargetIntLitCtx(lowered, node.operand, kind));
  }
  const k = operand.type.kind === 'vec' ? operand.type.elem : typeKey(operand.type);
  if (k !== 'i32' && k !== 'u32') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Unary "~" requires an i32 or u32 operand, got ${authorTypeText(operand.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const complement: Expr & { op: 'call' } = {
    op: 'call',
    type: operand.type,
    fn: '~',
    args: [operand],
  };
  if (!written) return complement;
  return foldKindlessOrRefuse(complement, node, sourceFile, diagnostics);
}
