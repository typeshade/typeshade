import type { Node, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../compiler/ts/source-file.js';
import type { TypeshadePosition, TypeshadeRange, TypeshadeTextSpan } from './types.js';

function isLineBreak(code: number): boolean {
  return code === 10 || code === 13;
}

export function clampPosition(
  sourceFile: SourceFile,
  line: number,
  character: number,
): { line: number; character: number } {
  const lineStarts = sourceFile.getLineStarts();
  const lineCount = lineStarts.length;
  const clampedLine = Math.max(0, Math.min(line, lineCount - 1));
  const lineStart = lineStarts[clampedLine]!;
  const lineEndWithBreak =
    clampedLine + 1 < lineCount ? lineStarts[clampedLine + 1]! : sourceFile.text.length;
  let lineEnd = lineEndWithBreak;
  while (lineEnd > lineStart && isLineBreak(sourceFile.text.charCodeAt(lineEnd - 1))) lineEnd--;
  const lineLength = lineEnd - lineStart;
  const clampedCharacter = Math.max(0, Math.min(character, lineLength));
  return { line: clampedLine, character: clampedCharacter };
}

/** Converts a zero-based editor position into a UTF-16 source offset, using the parsed source
 * file so CRLF and LF line endings are both handled correctly. */
export function offsetAt(sourceFile: SourceFile, position: TypeshadePosition): number {
  const clamped = clampPosition(sourceFile, position.line, position.character);
  return sourceFile.getPositionOfLineAndCharacter(clamped.line, clamped.character);
}

/** Converts a UTF-16 source offset into a zero-based editor position, using the parsed source
 * file. An offset past the end of the source clamps to the end. */
export function positionAt(sourceFile: SourceFile, offset: number): TypeshadePosition {
  const clampedOffset = Math.max(0, Math.min(offset, sourceFile.text.length));
  const lc = sourceFile.getLineAndCharacterOfPosition(clampedOffset);
  return { line: lc.line, character: lc.character };
}

/** Converts a UTF-16 offset span into the equivalent zero-based half-open range. */
export function rangeForSpan(sourceFile: SourceFile, span: TypeshadeTextSpan): TypeshadeRange {
  return {
    start: positionAt(sourceFile, span.start),
    end: positionAt(sourceFile, span.start + span.length),
  };
}

/** Converts a zero-based half-open range into the equivalent UTF-16 offset span. */
export function spanForRange(sourceFile: SourceFile, range: TypeshadeRange): TypeshadeTextSpan {
  const start = offsetAt(sourceFile, range.start);
  const end = offsetAt(sourceFile, range.end);
  return { start, length: Math.max(0, end - start) };
}

export function clampSpan(
  sourceFile: SourceFile,
  start: number,
  length: number,
): TypeshadeTextSpan {
  const max = sourceFile.text.length;
  const clampedStart = Math.max(0, Math.min(start, max));
  const end = Math.max(clampedStart, Math.min(start + length, max));
  return { start: clampedStart, length: end - clampedStart };
}

export function spanForDiagnostic(
  sourceFile: SourceFile,
  diagnostic: TsCompilerDiagnostic,
): TypeshadeTextSpan {
  return clampSpan(sourceFile, diagnostic.start, diagnostic.length);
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
