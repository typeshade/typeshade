import { ts } from '../../compiler/ts/api/index.js';
import { nodeAtPosition } from '../positions.js';
import { binaryExpressionSpanning } from './gpu-brand.js';
import {
  MATRIX_SHAPE_PREFIX,
  gpuShapeKeysOfType,
  gpuValueShape,
  hasOneGpuShape,
} from './gpu-shape.js';
import type { DiagnosticFilterContext } from './types.js';

const SAME_VALUE_COMPARISONS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
]);

export function isGpuComparisonOfOneShape(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  const binary = binaryExpressionSpanning(context, diagnostic);
  return (
    binary !== undefined &&
    SAME_VALUE_COMPARISONS.has(binary.operatorToken.kind) &&
    hasOneGpuShape(context, binary.left, binary.right)
  );
}

function assertionAt(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): ts.AsExpression | ts.SatisfiesExpression | undefined {
  const pos = diagnostic.start ?? 0;
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, pos);
  while (node !== undefined) {
    if (
      (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) &&
      pos >= node.getStart(context.sourceFile) &&
      pos < node.type.getStart(context.sourceFile)
    ) {
      return node;
    }
    node = node.parent;
  }
  return undefined;
}

export function isGpuAssertionOfOneShape(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  const checker = context.checker;
  const assertion = assertionAt(context, diagnostic);
  if (checker === undefined || assertion === undefined) return false;
  const shape = gpuValueShape(context, assertion.expression);
  if (shape === undefined) return false;
  const stated = gpuShapeKeysOfType(
    checker,
    checker.getTypeFromTypeNode(assertion.type),
    assertion,
  );
  return stated.size === 1 && stated.has(shape);
}

export function isLostBrandObject(
  context: DiagnosticFilterContext,
  object: ts.Expression,
): boolean {
  const checker = context.checker;
  if (checker === undefined) return false;
  const flags = checker.getTypeAtLocation(object).flags;
  if ((flags & (ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.Any)) === 0) {
    return false;
  }
  const shape = gpuValueShape(context, object);
  return shape !== undefined && !shape.startsWith(MATRIX_SHAPE_PREFIX);
}

export function isLostBrandElement(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  const checker = context.checker;
  const pos = diagnostic.start ?? 0;
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, pos);
  while (node !== undefined && !ts.isElementAccessExpression(node)) node = node.parent;
  if (checker === undefined || node === undefined || node.getStart(context.sourceFile) !== pos) {
    return false;
  }
  const index = checker.getTypeAtLocation(node.argumentExpression).flags;
  return (index & ts.TypeFlags.NumberLike) !== 0 && isLostBrandObject(context, node.expression);
}
