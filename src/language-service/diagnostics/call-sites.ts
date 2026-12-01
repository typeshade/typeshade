import ts from 'typescript';
import { nodeAtPosition } from '../positions.js';
import type { DiagnosticSpan, DiagnosticFilterContext } from './types.js';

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
      const start = body.getStart(context.sourceFile);
      return pos === start && diagnostic.length === body.getEnd() - start ? body : undefined;
    }
    if (ts.isVariableDeclaration(node)) {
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
    if (parent !== undefined && ts.isCallExpression(parent) && node.getStart() === pos) {
      const index = parent.arguments.indexOf(node as ts.Expression);
      if (index >= 0 && node.getEnd() === end) {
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
