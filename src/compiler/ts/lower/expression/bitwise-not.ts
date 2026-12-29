import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, PrefixUnaryExpression, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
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
import { pushDiag } from '../push-diag.js';
import { refuseKeyOperand } from './key-operands.js';
import { foldKindlessOrRefuse } from './kindless-division.js';
import { skipParens } from './parentheses.js';
import { bitOperandLeaf, integerOperand, noKindOperand } from './operand-reads.js';
import { nodeRunTable } from '../../source-file/run-state.js';

const peers = nodeRunTable<Node, ShaderType>();

function bitwiseNotOfLiteral(side: Expression): PrefixUnaryExpression | undefined {
  const inner = skipParens(side);
  return isPrefixUnaryExpression(inner) &&
    inner.operator === SyntaxKind.TildeToken &&
    isIntegerLiteralTree(inner.operand, true)
    ? inner
    : undefined;
}

function isPeerBitOperator(kind: SyntaxKind): boolean {
  return (
    kind === SyntaxKind.AmpersandToken ||
    kind === SyntaxKind.BarToken ||
    kind === SyntaxKind.CaretToken
  );
}

export function waitsForPeer(operator: SyntaxKind, side: Expression): boolean {
  return isPeerBitOperator(operator) && bitwiseNotOfLiteral(side) !== undefined;
}

export function notePeerOfBitwiseNot(
  operator: SyntaxKind,
  side: Expression,
  peer: ShaderType | undefined,
): void {
  const inner = isPeerBitOperator(operator) ? bitwiseNotOfLiteral(side) : undefined;
  if (inner !== undefined && peer !== undefined && isIntScalar(peer)) peers.set(inner, peer);
}

function isOperandOfBitwiseNot(node: Expression): boolean {
  let parent = node.parent;
  while (isParenthesizedExpression(parent)) parent = parent.parent;
  return isPrefixUnaryExpression(parent) && parent.operator === SyntaxKind.TildeToken;
}

function inShiftAmount(node: Expression): boolean {
  let child: Node = node;
  let parent = child.parent;
  while (
    isParenthesizedExpression(parent) ||
    (isPrefixUnaryExpression(parent) && parent.operator === SyntaxKind.TildeToken)
  ) {
    child = parent;
    parent = child.parent;
  }
  if (!isBinaryExpression(parent) || parent.right !== child) return false;
  const kind = parent.operatorToken.kind;
  return (
    kind === SyntaxKind.LessThanLessThanToken ||
    kind === SyntaxKind.GreaterThanGreaterThanToken ||
    kind === SyntaxKind.GreaterThanGreaterThanGreaterThanToken ||
    kind === SyntaxKind.LessThanLessThanEqualsToken ||
    kind === SyntaxKind.GreaterThanGreaterThanEqualsToken ||
    kind === SyntaxKind.GreaterThanGreaterThanGreaterThanEqualsToken
  );
}

export function lowerBitwiseNot(
  operand: Expr,
  node: PrefixUnaryExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (refuseKeyOperand(operand.type, '~', node, sourceFile, diagnostics)) return undefined;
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
      !inShiftAmount(node) &&
      !isOperandOfBitwiseNot(node) &&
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
