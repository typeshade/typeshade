import ts from 'typescript';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { i32T, u32T } from '../../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import {
  foldNumericLit,
  isIntegerLiteralTree,
  isIntScalar,
  reportIntLitRange,
  retargetIntLitCtx,
} from '../../lit-coerce.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { noteDemand, softDemands } from '../../use-inference.js';
import { skipParens } from '../function/return-checks.js';
import { pushDiag } from '../push-diag.js';
import { foldKindlessOrRefuse } from './kindless-division.js';
import { bitOperandLeaf, integerOperand, noKindOperand } from './operand-reads.js';

const peers = new WeakMap<ts.Node, ShaderType>();

function bitwiseNotOfLiteral(side: ts.Expression): ts.PrefixUnaryExpression | undefined {
  const inner = skipParens(side);
  return ts.isPrefixUnaryExpression(inner) &&
    inner.operator === ts.SyntaxKind.TildeToken &&
    isIntegerLiteralTree(inner.operand, true)
    ? inner
    : undefined;
}

function isPeerBitOperator(kind: ts.SyntaxKind): boolean {
  return (
    kind === ts.SyntaxKind.AmpersandToken ||
    kind === ts.SyntaxKind.BarToken ||
    kind === ts.SyntaxKind.CaretToken
  );
}

export function waitsForPeer(operator: ts.SyntaxKind, side: ts.Expression): boolean {
  return isPeerBitOperator(operator) && bitwiseNotOfLiteral(side) !== undefined;
}

export function notePeerOfBitwiseNot(
  operator: ts.SyntaxKind,
  side: ts.Expression,
  peer: ShaderType | undefined,
): void {
  const inner = isPeerBitOperator(operator) ? bitwiseNotOfLiteral(side) : undefined;
  if (inner !== undefined && peer !== undefined && isIntScalar(peer)) peers.set(inner, peer);
}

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
  let kind: ShaderType = i32T;
  if (noKindOperand(operand, node.operand)) {
    const lit = foldNumericLit(operand);
    kind =
      lit.op === 'lit' && typeof lit.value === 'number' && lit.value > 2147483647 ? u32T : i32T;
    const lowered = (written = operand);
    operand = softDemands(() => retargetIntLitCtx(lowered, node.operand, kind));
    const target = peers.get(node) ?? kind;
    if (
      !isIntScalar(operand.type) &&
      reportIntLitRange(lowered, node.operand, target, sourceFile, diagnostics)
    )
      return undefined;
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
