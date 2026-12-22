import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { isIntersectionType, isUnionType } from 'typescript/sync';
import type { Diagnostic, Type } from 'typescript/sync';
import { nodeAtPosition } from '../positions.js';
import { spanOfCheckerDiagnostic } from './spans.js';
import { ERASING_OPERATORS, ERASING_UNARY_OPERATORS } from '../projection/erasing-operators.js';
import { BOOLEAN_BITWISE_OPERATORS, GPU_BRAND_TAG_NAMES } from './gpu-tables.js';
import type { DiagnosticSpan, DiagnosticFilterContext } from './types.js';
import {
  UNIQUE_SYMBOL_PROPERTY,
  erasedNameOf,
  gpuArithmeticShape,
  hasOneGpuShape,
} from './gpu-shape.js';

export function isGpuBrandedType(type: Type): boolean {
  if (isUnionType(type) || isIntersectionType(type)) return type.getTypes().some(isGpuBrandedType);
  return type.getProperties().some((property) => {
    const tag = UNIQUE_SYMBOL_PROPERTY.exec(property.name)?.[1];
    return tag !== undefined && GPU_BRAND_TAG_NAMES.has(tag);
  });
}

export function isGpuExpression(context: DiagnosticFilterContext, expression: Expression): boolean {
  if (context.checker === undefined) return false;
  return isGpuBrandedType(context.checker.getTypeAtLocation(expression));
}

export function binaryExpressionAt(
  context: DiagnosticFilterContext,
  diagnostic: DiagnosticSpan,
): BinaryExpression | undefined {
  let node: Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.start);
  while (node !== undefined) {
    if (isBinaryExpression(node)) return node;
    node = node.parent;
  }
  return undefined;
}

export function binaryExpressionSpanning(
  context: DiagnosticFilterContext,
  diagnostic: DiagnosticSpan,
): BinaryExpression | undefined {
  const pos = diagnostic.start;
  const end = pos + diagnostic.length;
  let node: Node | undefined = nodeAtPosition(context.sourceFile, pos);
  while (node !== undefined) {
    if (isBinaryExpression(node) && node.getStart() === pos && node.getEnd() === end) return node;
    node = node.parent;
  }
  return undefined;
}

export function binaryExpressionOfOperatorError(
  context: DiagnosticFilterContext,
  span: DiagnosticSpan,
): BinaryExpression | undefined {
  const spanning = binaryExpressionSpanning(context, span);
  if (spanning !== undefined) return spanning;
  const end = span.start + span.length;
  let node: Node | undefined = nodeAtPosition(context.sourceFile, span.start);
  while (node !== undefined) {
    if (
      isBinaryExpression(node) &&
      node.operatorToken.getStart() === span.start &&
      node.operatorToken.getEnd() === end
    ) {
      return node;
    }
    node = node.parent;
  }
  return undefined;
}

function isGpuValue(context: DiagnosticFilterContext, expression: Expression): boolean {
  return (
    isGpuExpression(context, expression) || gpuArithmeticShape(context, expression) !== undefined
  );
}

export function isGpuLeftOperand(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const binary = binaryExpressionAt(context, spanOfCheckerDiagnostic(diagnostic));
  if (binary === undefined) return false;
  const pos = diagnostic.pos;
  if (pos < binary.left.getStart() || pos >= binary.operatorToken.getStart()) return false;
  return isGpuValue(context, binary.left);
}

export function isGpuRightOperand(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const { start, length } = spanOfCheckerDiagnostic(diagnostic);
  const end = start + length;
  let node: Node | undefined = nodeAtPosition(context.sourceFile, start);
  while (node !== undefined) {
    if (
      isBinaryExpression(node) &&
      node.right.getStart() === start &&
      node.right.getEnd() === end
    ) {
      return isGpuValue(context, node.right);
    }
    node = node.parent;
  }
  return false;
}

export function isGpuBinaryOperand(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const binary = binaryExpressionSpanning(context, spanOfCheckerDiagnostic(diagnostic));
  if (binary === undefined) return false;
  const result = ERASING_OPERATORS.get(binary.operatorToken.kind);
  if (result === 'bool') return hasOneGpuShape(context, binary.left, binary.right);
  if (result !== 'shape') return false;
  return isGpuValue(context, binary.left) || isGpuValue(context, binary.right);
}

export function isGpuMaskOperation(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const binary = binaryExpressionOfOperatorError(context, spanOfCheckerDiagnostic(diagnostic));
  if (binary === undefined || !BOOLEAN_BITWISE_OPERATORS.has(binary.operatorToken.kind)) {
    return false;
  }
  const kind = binary.operatorToken.kind;
  if (kind === SyntaxKind.AmpersandToken || kind === SyntaxKind.BarToken) return true;
  return isGpuValue(context, binary.left) || isGpuValue(context, binary.right);
}

export function hasGpuArithmetic(
  context: DiagnosticFilterContext,
  node: Node,
  expanding: ReadonlySet<Node> = new Set(),
): boolean {
  if (isIdentifier(node)) {
    const erased = erasedNameOf(context, node, expanding);
    return erased !== undefined && hasGpuArithmetic(context, erased.operation, erased.expanding);
  }
  if (
    isBinaryExpression(node) &&
    ERASING_OPERATORS.has(node.operatorToken.kind) &&
    (isGpuExpression(context, node.left) || isGpuExpression(context, node.right))
  ) {
    return true;
  }
  if (
    (isPrefixUnaryExpression(node) || isPostfixUnaryExpression(node)) &&
    ERASING_UNARY_OPERATORS.has(node.operator) &&
    isGpuExpression(context, node.operand)
  ) {
    return true;
  }
  return (
    node.forEachChild((child) =>
      hasGpuArithmetic(context, child, expanding) ? true : undefined,
    ) ?? false
  );
}
