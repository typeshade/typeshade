import type { Node } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../compiler/ts/source-file.js';
import type { TypeshadePosition, TypeshadeRange, TypeshadeTextSpan } from './types.js';

function isLineBreak(code: number): boolean {
  return code === 10 || code === 13 || code === 0x2028 || code === 0x2029;
}

let lastText: string | undefined;
let lastStarts: readonly number[] = [0];

function lineStartsOf(text: string): readonly number[] {
  if (text === lastText) return lastStarts;
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 13 && text.charCodeAt(i + 1) === 10) i++;
    else if (!isLineBreak(code)) continue;
    starts.push(i + 1);
  }
  lastText = text;
  lastStarts = starts;
  return starts;
}

function lastLineStartAtOrBefore(starts: readonly number[], offset: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (starts[middle]! <= offset) low = middle;
    else high = middle - 1;
  }
  return low;
}

export function clampPosition(
  text: string,
  line: number,
  character: number,
): { line: number; character: number } {
  const lineStarts = lineStartsOf(text);
  const lineCount = lineStarts.length;
  const clampedLine = Math.max(0, Math.min(line, lineCount - 1));
  const lineStart = lineStarts[clampedLine]!;
  const lineEndWithBreak = clampedLine + 1 < lineCount ? lineStarts[clampedLine + 1]! : text.length;
  let lineEnd = lineEndWithBreak;
  while (lineEnd > lineStart && isLineBreak(text.charCodeAt(lineEnd - 1))) lineEnd--;
  const lineLength = lineEnd - lineStart;
  const clampedCharacter = Math.max(0, Math.min(character, lineLength));
  return { line: clampedLine, character: clampedCharacter };
}

/** Converts a zero-based editor position into a UTF-16 offset of `text`, so CRLF and LF line
 * endings are both handled correctly. */
export function offsetAt(text: string, position: TypeshadePosition): number {
  const clamped = clampPosition(text, position.line, position.character);
  return lineStartsOf(text)[clamped.line]! + clamped.character;
}

/** Converts a UTF-16 offset of `text` into a zero-based editor position. An offset past the end
 * of the text clamps to the end. */
export function positionAt(text: string, offset: number): TypeshadePosition {
  const clampedOffset = Math.max(0, Math.min(offset, text.length));
  const starts = lineStartsOf(text);
  const line = lastLineStartAtOrBefore(starts, clampedOffset);
  return { line, character: clampedOffset - starts[line]! };
}

/** Converts a UTF-16 offset span of `text` into the equivalent zero-based half-open range. */
export function rangeForSpan(text: string, span: TypeshadeTextSpan): TypeshadeRange {
  return {
    start: positionAt(text, span.start),
    end: positionAt(text, span.start + span.length),
  };
}

/** Converts a zero-based half-open range of `text` into the equivalent UTF-16 offset span. */
export function spanForRange(text: string, range: TypeshadeRange): TypeshadeTextSpan {
  const start = offsetAt(text, range.start);
  const end = offsetAt(text, range.end);
  return { start, length: Math.max(0, end - start) };
}

export function clampSpan(text: string, start: number, length: number): TypeshadeTextSpan {
  const max = text.length;
  const clampedStart = Math.max(0, Math.min(start, max));
  const end = Math.max(clampedStart, Math.min(start + length, max));
  return { start: clampedStart, length: end - clampedStart };
}

export function spanForDiagnostic(
  text: string,
  diagnostic: TsCompilerDiagnostic,
): TypeshadeTextSpan {
  return clampSpan(text, diagnostic.start, diagnostic.length);
}

export function wordSpan(source: string, offset: number): TypeshadeTextSpan {
  let start = offset;
  let end = offset;
  while (start > 0 && /[A-Za-z0-9_@]/.test(source[start - 1]!)) start--;
  while (end < source.length && /[A-Za-z0-9_@]/.test(source[end]!)) end++;
  return { start, length: end - start };
}

export function nodeAtPosition(root: Node, pos: number): Node {
  let found: Node = root;
  const visit = (node: Node): void => {
    if (pos >= node.getStart() && pos < node.getEnd()) {
      found = node;
      node.forEachChild(visit);
    }
  };
  visit(root);
  return found;
}

export function touchingNodeAtPosition(root: Node, pos: number): Node {
  const node = nodeAtPosition(root, pos);
  if (isIdentifier(node) || pos <= 0) return node;
  const before = nodeAtPosition(root, pos - 1);
  return isIdentifier(before) && before.getEnd() === pos ? before : node;
}
