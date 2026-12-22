import type { ExpressionStatement, Node, SourceFile } from 'typescript/ast';
import { isExpressionStatement, isStringLiteral } from 'typescript/ast/is';

/** The exact string the directive must carry. */
export const USE_TYPESHADE = 'use typeshade';

export function isDirectiveStatement(node: Node): node is ExpressionStatement {
  return (
    isExpressionStatement(node) &&
    isStringLiteral(node.expression) &&
    node.expression.text === USE_TYPESHADE
  );
}

export function directiveStatementOf(sourceFile: SourceFile): ExpressionStatement | undefined {
  return sourceFile.statements.find(isDirectiveStatement);
}
