import ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { hasNoWrittenType } from '../abstract-const.js';
import { isIntegerLiteralTree } from '../lit-coerce.js';
import { untypedListOf } from './expression-array/untyped-list.js';
import { isIntegerWritten } from '../integer-written.js';

export function writtenIntegerTree(node: ts.Expression, scope: LoweringScope): boolean {
  if (ts.isParenthesizedExpression(node)) return writtenIntegerTree(node.expression, scope);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    return writtenIntegerTree(node.operand, scope);
  }
  if (ts.isIdentifier(node)) return scope.resolve(node.text)?.abstract?.integerWritten === true;
  if (ts.isBinaryExpression(node)) {
    const k = node.operatorToken.kind;
    return (
      (k === ts.SyntaxKind.PlusToken ||
        k === ts.SyntaxKind.MinusToken ||
        k === ts.SyntaxKind.AsteriskToken ||
        k === ts.SyntaxKind.SlashToken) &&
      writtenIntegerTree(node.left, scope) &&
      writtenIntegerTree(node.right, scope)
    );
  }
  return isIntegerLiteralTree(node);
}

export function writtenTypeOf(
  decl: ts.VariableDeclaration | ts.PropertyDeclaration,
  sourceFile: ts.SourceFile,
): ts.TypeNode | undefined {
  const projectedList =
    decl.type !== undefined &&
    decl.initializer !== undefined &&
    untypedListOf(decl.initializer, true) !== undefined &&
    hasNoWrittenType(decl, sourceFile);
  if (projectedList || decl.type?.kind === ts.SyntaxKind.NumberKeyword) return undefined;
  return decl.type;
}

export function writesFloatLiteral(node: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(node)) return writesFloatLiteral(node.expression);
  if (ts.isPrefixUnaryExpression(node)) return writesFloatLiteral(node.operand);
  if (ts.isBinaryExpression(node)) {
    return writesFloatLiteral(node.left) || writesFloatLiteral(node.right);
  }
  return ts.isNumericLiteral(node) && !isIntegerWritten(node);
}

export function takesIntLiteral(
  folded: Expr,
  node: ts.Expression,
): folded is Expr & { readonly op: 'lit'; readonly value: number } {
  return (
    folded.op === 'lit' &&
    typeof folded.value === 'number' &&
    Number.isInteger(folded.value) &&
    !writesFloatLiteral(node)
  );
}
