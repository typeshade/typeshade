import { ts } from '../../compiler/ts/api/index.js';
import { nodeAtPosition } from '../positions.js';
import type { DiagnosticSpan, DiagnosticFilterContext } from './types.js';

function wrappedExpression(expression: ts.Expression): ts.Expression | undefined {
  return ts.isParenthesizedExpression(expression) ||
    ts.isNonNullExpression(expression) ||
    ts.isAsExpression(expression) ||
    ts.isSatisfiesExpression(expression)
    ? expression.expression
    : undefined;
}

export function unwrapped(expression: ts.Expression): ts.Expression {
  let inner = expression;
  for (let next = wrappedExpression(inner); next !== undefined; next = wrappedExpression(inner)) {
    inner = next;
  }
  return inner;
}

export function occupiesSpan(expression: ts.Expression, start: number, end: number): boolean {
  for (let inner: ts.Expression | undefined = expression; inner; inner = wrappedExpression(inner)) {
    if (inner.getStart() === start && inner.getEnd() === end) return true;
  }
  return false;
}

export function assignedExpressionAt(
  context: DiagnosticFilterContext,
  diagnostic: DiagnosticSpan,
): ts.Expression | undefined {
  const pos = diagnostic.start ?? 0;
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, pos);
  while (node !== undefined) {
    if (ts.isReturnStatement(node)) return node.expression;
    if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) {
      const body = node.body;
      return occupiesSpan(body, pos, pos + (diagnostic.length ?? 0)) ? body : undefined;
    }
    if (ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isPropertyDeclaration(node)) {
      const initializer = node.initializer;
      return initializer !== undefined && pos < initializer.getStart() ? initializer : undefined;
    }
    if (ts.isPropertyAssignment(node)) {
      return pos < node.initializer.getStart() ? node.initializer : undefined;
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      return pos < node.operatorToken.getStart() ? node.right : undefined;
    }
    node = node.parent;
  }
  return undefined;
}

export interface ArgumentPosition {
  readonly call: ts.CallExpression;
  readonly index: number;
  readonly argument: ts.Expression;
}

export function argumentAt(
  context: DiagnosticFilterContext,
  diagnostic: DiagnosticSpan,
): ArgumentPosition | undefined {
  const pos = diagnostic.start ?? 0;
  const end = pos + (diagnostic.length ?? 0);
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, pos);
  while (node !== undefined) {
    const parent: ts.Node | undefined = node.parent;
    if (parent !== undefined && ts.isCallExpression(parent)) {
      const index = parent.arguments.indexOf(node as ts.Expression);
      if (index >= 0 && occupiesSpan(node as ts.Expression, pos, end)) {
        return { call: parent, index, argument: node as ts.Expression };
      }
    }
    node = parent;
  }
  return undefined;
}

export function calleeCallAt(
  context: DiagnosticFilterContext,
  diagnostic: DiagnosticSpan,
): ts.CallExpression | undefined {
  const pos = diagnostic.start ?? 0;
  const end = pos + (diagnostic.length ?? 0);
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, pos);
  while (node !== undefined) {
    if (node.getStart() === pos && node.getEnd() === end) {
      if (ts.isCallExpression(node)) return node;
      const parent: ts.Node | undefined = node.parent;
      if (parent !== undefined && ts.isCallExpression(parent) && parent.expression === node) {
        return parent;
      }
    }
    node = node.parent;
  }
  return undefined;
}
