import { SyntaxKind } from 'typescript/ast';
import type { CallExpression, Expression, Node } from 'typescript/ast';
import {
  isArrowFunction,
  isAsExpression,
  isBinaryExpression,
  isBlock,
  isCallExpression,
  isNonNullExpression,
  isParameterDeclaration,
  isParenthesizedExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isReturnStatement,
  isSatisfiesExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { nodeAtPosition } from '../positions.js';
import type { DiagnosticSpan, DiagnosticFilterContext } from './types.js';

function wrappedExpression(expression: Expression): Expression | undefined {
  return isParenthesizedExpression(expression) ||
    isNonNullExpression(expression) ||
    isAsExpression(expression) ||
    isSatisfiesExpression(expression)
    ? expression.expression
    : undefined;
}

export function unwrapped(expression: Expression): Expression {
  let inner = expression;
  for (let next = wrappedExpression(inner); next !== undefined; next = wrappedExpression(inner)) {
    inner = next;
  }
  return inner;
}

export function occupiesSpan(expression: Expression, start: number, end: number): boolean {
  for (let inner: Expression | undefined = expression; inner; inner = wrappedExpression(inner)) {
    if (inner.getStart() === start && inner.getEnd() === end) return true;
  }
  return false;
}

export function assignedExpressionAt(
  context: DiagnosticFilterContext,
  diagnostic: DiagnosticSpan,
): Expression | undefined {
  const pos = diagnostic.start ?? 0;
  let node: Node | undefined = nodeAtPosition(context.sourceFile, pos);
  while (node !== undefined) {
    if (isReturnStatement(node)) return node.expression;
    if (isArrowFunction(node) && !isBlock(node.body)) {
      const body = node.body;
      return occupiesSpan(body, pos, pos + (diagnostic.length ?? 0)) ? body : undefined;
    }
    if (
      isVariableDeclaration(node) ||
      isParameterDeclaration(node) ||
      isPropertyDeclaration(node)
    ) {
      const initializer = node.initializer;
      return initializer !== undefined && pos < initializer.getStart() ? initializer : undefined;
    }
    if (isPropertyAssignment(node)) {
      return pos < node.initializer.getStart() ? node.initializer : undefined;
    }
    if (isBinaryExpression(node) && node.operatorToken.kind === SyntaxKind.EqualsToken) {
      return pos < node.operatorToken.getStart() ? node.right : undefined;
    }
    node = node.parent;
  }
  return undefined;
}

export interface ArgumentPosition {
  readonly call: CallExpression;
  readonly index: number;
  readonly argument: Expression;
}

export function argumentAt(
  context: DiagnosticFilterContext,
  diagnostic: DiagnosticSpan,
): ArgumentPosition | undefined {
  const pos = diagnostic.start ?? 0;
  const end = pos + (diagnostic.length ?? 0);
  let node: Node | undefined = nodeAtPosition(context.sourceFile, pos);
  while (node !== undefined) {
    const parent: Node | undefined = node.parent;
    if (parent !== undefined && isCallExpression(parent)) {
      const index = parent.arguments.indexOf(node as Expression);
      if (index >= 0 && occupiesSpan(node as Expression, pos, end)) {
        return { call: parent, index, argument: node as Expression };
      }
    }
    node = parent;
  }
  return undefined;
}

export function calleeCallAt(
  context: DiagnosticFilterContext,
  diagnostic: DiagnosticSpan,
): CallExpression | undefined {
  const pos = diagnostic.start ?? 0;
  const end = pos + (diagnostic.length ?? 0);
  let node: Node | undefined = nodeAtPosition(context.sourceFile, pos);
  while (node !== undefined) {
    if (node.getStart() === pos && node.getEnd() === end) {
      if (isCallExpression(node)) return node;
      const parent: Node | undefined = node.parent;
      if (parent !== undefined && isCallExpression(parent) && parent.expression === node) {
        return parent;
      }
    }
    node = node.parent;
  }
  return undefined;
}
