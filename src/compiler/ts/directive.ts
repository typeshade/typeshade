import { ScriptKind } from 'typescript/ast';
import { parseSourceFile } from './program/source-file.js';
import { directiveStatementOf, isDirectiveStatement } from './directive-statement.js';

/**
 * Parse `text` as the file `fileName` and return the span of its first top-level
 * `"use typeshade";` statement, or `undefined` if none is present.
 *
 * Only top-level statements are examined (no nested scopes). Single- and double-quoted
 * string literals count; template literals and concatenations do not.
 */
export function findUseTypeshadeDirective(
  text: string,
  fileName: string,
): { readonly start: number; readonly length: number } | undefined {
  const sourceFile = parseSourceFile(fileName, text, ScriptKind.TS);
  const statement = directiveStatementOf(sourceFile);
  if (statement === undefined) return undefined;
  const start = statement.getStart(sourceFile);
  return { start, length: statement.getEnd() - start };
}

/**
 * True when `text`, parsed as the file `fileName`, contains at least one top-level
 * `"use typeshade";`.
 */
export function hasUseTypeshadeDirective(text: string, fileName: string): boolean {
  return findUseTypeshadeDirective(text, fileName) !== undefined;
}

/**
 * True when `text`, parsed as a TypeScript file, has a top-level `"use typeshade";` statement
 * at exactly `span` (a span `findUseTypeshadeDirective` returned).
 */
export function isUseTypeshadeDirective(
  text: string,
  span: { readonly start: number; readonly length: number },
): boolean {
  const sourceFile = parseSourceFile('directive.ts', text, ScriptKind.TS);
  return sourceFile.statements.some((statement) => {
    const start = statement.getStart(sourceFile);
    return (
      isDirectiveStatement(statement) &&
      start === span.start &&
      statement.getEnd() - start === span.length
    );
  });
}
