import type { TextSpan } from '../../core/text-span.js';
import { directiveSpans } from './directive-scan.js';

const BYTE_ORDER_MARK = '\uFEFF';

function spansIn(text: string): TextSpan[] {
  const markLength = text.startsWith(BYTE_ORDER_MARK) ? BYTE_ORDER_MARK.length : 0;
  return directiveSpans(text.slice(markLength)).map((span) => ({
    start: span.start + markLength,
    length: span.length,
  }));
}

/**
 * Read `text` as a TypeScript file and return the span of its first top-level
 * `"use typeshade";` statement, or `undefined` if none is present.
 *
 * Only top-level statements are examined (no nested scopes). Single- and double-quoted
 * string literals count; template literals and concatenations do not. The span is in `text`,
 * a leading byte order mark included. The TypeScript scanner reads it, so it needs no compiler.
 */
export function findUseTypeshadeDirective(text: string, _fileName: string): TextSpan | undefined {
  return spansIn(text)[0];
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
export function isUseTypeshadeDirective(text: string, span: TextSpan): boolean {
  return spansIn(text).some((found) => found.start === span.start && found.length === span.length);
}
