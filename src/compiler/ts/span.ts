import { ts } from './api/index.js';
import type { SourceSpan } from '../../core/ir/span.js';

export function spanOf(sourceFile: ts.SourceFile, node: ts.Node): SourceSpan {
  const start = node.getStart(sourceFile);
  const end = node.getEnd();
  const startPos = sourceFile.getLineAndCharacterOfPosition(start);
  const endPos = sourceFile.getLineAndCharacterOfPosition(end);
  return {
    file: sourceFile.fileName,
    start,
    length: end - start,
    line: startPos.line,
    character: startPos.character,
    endLine: endPos.line,
    endCharacter: endPos.character,
  };
}

export function withSpan<T extends object>(value: T, sourceFile: ts.SourceFile, node: ts.Node): T {
  const target = value as { span?: SourceSpan };
  if (target.span === undefined) target.span = spanOf(sourceFile, node);
  return value;
}
