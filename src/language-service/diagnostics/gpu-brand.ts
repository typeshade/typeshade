import ts from 'typescript';
import { nodeAtPosition } from '../positions.js';
import { ERASING_OPERATORS, ERASING_UNARY_OPERATORS } from '../projection.js';
import { BOOLEAN_BITWISE_OPERATORS, GPU_BRAND_TAG_NAMES } from './gpu-tables.js';
import type { DiagnosticSpan, DiagnosticFilterContext } from './types.js';
import {
  UNIQUE_SYMBOL_PROPERTY,
  erasedNameOf,
  gpuArithmeticShape,
  hasOneGpuShape,
} from './gpu-shape.js';

export function isGpuBrandedType(type: ts.Type): boolean {
  if (type.isUnionOrIntersection()) return type.types.some(isGpuBrandedType);
  return type.getProperties().some((property) => {
    const tag = UNIQUE_SYMBOL_PROPERTY.exec(property.getName())?.[1];
    return tag !== undefined && GPU_BRAND_TAG_NAMES.has(tag);
  });
}

export function isGpuExpression(
  context: DiagnosticFilterContext,
  expression: ts.Expression,
): boolean {
  if (context.checker === undefined) return false;
  return isGpuBrandedType(context.checker.getTypeAtLocation(expression));
}

export function binaryExpressionAt(
  context: DiagnosticFilterContext,
  diagnostic: DiagnosticSpan,
): ts.BinaryExpression | undefined {
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.start ?? 0);
  while (node !== undefined) {
    if (ts.isBinaryExpression(node)) return node;
    node = node.parent;
  }
  return undefined;
}

export function binaryExpressionSpanning(
  context: DiagnosticFilterContext,
  diagnostic: DiagnosticSpan,
): ts.BinaryExpression | undefined {
  const pos = diagnostic.start ?? 0;
  const end = pos + (diagnostic.length ?? 0);
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, pos);
  while (node !== undefined) {
    if (ts.isBinaryExpression(node) && node.getStart() === pos && node.getEnd() === end)
      return node;
    node = node.parent;
  }
  return undefined;
}

function isGpuValue(context: DiagnosticFilterContext, expression: ts.Expression): boolean {
  return (
    isGpuExpression(context, expression) || gpuArithmeticShape(context, expression) !== undefined
  );
}

export function isGpuLeftOperand(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  const binary = binaryExpressionAt(context, diagnostic);
  if (binary === undefined) return false;
  const pos = diagnostic.start ?? 0;
  if (pos < binary.left.getStart() || pos >= binary.operatorToken.getStart()) return false;
  return isGpuValue(context, binary.left);
}

export function isGpuRightOperand(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  const pos = diagnostic.start ?? 0;
  const end = pos + (diagnostic.length ?? 0);
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, pos);
  while (node !== undefined) {
    if (ts.isBinaryExpression(node) && node.right.getStart() === pos && node.right.getEnd() === end)
      return isGpuValue(context, node.right);
    node = node.parent;
  }
  return false;
}

export function isGpuBinaryOperand(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  const binary = binaryExpressionSpanning(context, diagnostic);
  if (binary === undefined) return false;
  const result = ERASING_OPERATORS.get(binary.operatorToken.kind);
  if (result === 'bool') return hasOneGpuShape(context, binary.left, binary.right);
  if (result !== 'shape') return false;
  return isGpuValue(context, binary.left) || isGpuValue(context, binary.right);
}

export function isGpuMaskOperation(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  const binary = binaryExpressionSpanning(context, diagnostic);
  if (binary === undefined || !BOOLEAN_BITWISE_OPERATORS.has(binary.operatorToken.kind)) {
    return false;
  }
  const kind = binary.operatorToken.kind;
  if (kind === ts.SyntaxKind.AmpersandToken || kind === ts.SyntaxKind.BarToken) return true;
  return isGpuValue(context, binary.left) || isGpuValue(context, binary.right);
}

export function hasGpuArithmetic(
  context: DiagnosticFilterContext,
  node: ts.Node,
  expanding: ReadonlySet<ts.Node> = new Set(),
): boolean {
  if (ts.isIdentifier(node)) {
    const erased = erasedNameOf(context, node, expanding);
    return erased !== undefined && hasGpuArithmetic(context, erased.operation, erased.expanding);
  }
  if (
    ts.isBinaryExpression(node) &&
    ERASING_OPERATORS.has(node.operatorToken.kind) &&
    (isGpuExpression(context, node.left) || isGpuExpression(context, node.right))
  ) {
    return true;
  }
  if (
    (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
    ERASING_UNARY_OPERATORS.has(node.operator) &&
    isGpuExpression(context, node.operand)
  ) {
    return true;
  }
  return (
    ts.forEachChild(node, (child) =>
      hasGpuArithmetic(context, child, expanding) ? true : undefined,
    ) ?? false
  );
}
