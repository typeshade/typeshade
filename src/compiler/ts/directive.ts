import type { ExpressionStatement, Node, SourceFile } from 'typescript/ast';
import { isExpressionStatement, isStringLiteral } from 'typescript/ast/is';

/** The exact string the directive must carry. */
export const USE_TYPESHADE = 'use typeshade';

/**
 * Returns true when `node` is a top-level `"use typeshade";` statement.
 *
 * Accepts both single- and double-quoted string literals. Does not accept
 * template literals or concatenated expressions.
 */
export function isUseTypeshadeDirective(node: Node): boolean {
  if (!isExpressionStatement(node)) return false;
  const expr = node.expression;
  if (!isStringLiteral(expr)) return false;
  return expr.text === USE_TYPESHADE;
}

/**
 * Scan the top-level statements of a SourceFile and return the first
 * `"use typeshade";` directive, or `undefined` if none is present.
 *
 * Only direct children of the SourceFile are examined (no nested scopes).
 */
export function findUseTypeshadeDirective(sourceFile: SourceFile): ExpressionStatement | undefined {
  for (const stmt of sourceFile.statements) {
    if (isUseTypeshadeDirective(stmt)) {
      return stmt as ExpressionStatement;
    }
  }
  return undefined;
}

/**
 * True when the SourceFile contains at least one top-level `"use typeshade";`.
 */
export function hasUseTypeshadeDirective(sourceFile: SourceFile): boolean {
  return findUseTypeshadeDirective(sourceFile) !== undefined;
}
