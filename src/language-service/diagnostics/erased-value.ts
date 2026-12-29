import { SyntaxKind } from 'typescript/ast';
import type { AsExpression, Expression, Node, SatisfiesExpression } from 'typescript/ast';
import {
  isAsExpression,
  isElementAccessExpression,
  isSatisfiesExpression,
} from 'typescript/ast/is';
import { TypeFlags } from 'typescript/sync';
import type { Diagnostic } from 'typescript/sync';
import { nodeAtPosition } from '../positions.js';
import { spanOfCheckerDiagnostic } from './spans.js';
import { binaryExpressionSpanning } from './gpu-brand.js';
import {
  MATRIX_SHAPE_PREFIX,
  gpuShapeKeysOfType,
  gpuValueShape,
  hasOneGpuShape,
} from './gpu-shape.js';
import { isTypeParameterShape } from './type-parameter-arithmetic.js';
import type { DiagnosticFilterContext } from './types.js';

const SAME_VALUE_COMPARISONS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.EqualsEqualsEqualsToken,
  SyntaxKind.ExclamationEqualsEqualsToken,
  SyntaxKind.EqualsEqualsToken,
  SyntaxKind.ExclamationEqualsToken,
]);

export function isGpuComparisonOfOneShape(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const binary = binaryExpressionSpanning(context, spanOfCheckerDiagnostic(diagnostic));
  return (
    binary !== undefined &&
    SAME_VALUE_COMPARISONS.has(binary.operatorToken.kind) &&
    hasOneGpuShape(context, binary.left, binary.right)
  );
}

function assertionAt(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): AsExpression | SatisfiesExpression | undefined {
  const pos = diagnostic.pos;
  let node: Node | undefined = nodeAtPosition(context.sourceFile, pos);
  while (node !== undefined) {
    if (
      (isAsExpression(node) || isSatisfiesExpression(node)) &&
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
  diagnostic: Diagnostic,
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

export function isLostBrandObject(context: DiagnosticFilterContext, object: Expression): boolean {
  const checker = context.checker;
  if (checker === undefined) return false;
  const flags = checker.getTypeAtLocation(object).flags;
  if ((flags & (TypeFlags.NumberLike | TypeFlags.BooleanLike | TypeFlags.Any)) === 0) {
    return false;
  }
  const shape = gpuValueShape(context, object);
  return (
    shape !== undefined && !isTypeParameterShape(shape) && !shape.startsWith(MATRIX_SHAPE_PREFIX)
  );
}

export function isLostBrandElement(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const checker = context.checker;
  const pos = diagnostic.pos;
  let node: Node | undefined = nodeAtPosition(context.sourceFile, pos);
  while (node !== undefined && !isElementAccessExpression(node)) node = node.parent;
  if (checker === undefined || node === undefined || node.getStart(context.sourceFile) !== pos) {
    return false;
  }
  const index = checker.getTypeAtLocation(node.argumentExpression).flags;
  return (index & TypeFlags.NumberLike) !== 0 && isLostBrandObject(context, node.expression);
}
