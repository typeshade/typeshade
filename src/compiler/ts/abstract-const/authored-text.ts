import type ts from 'typescript';
import { projectedSpans } from '../abstract-const.js';
import { writtenRange } from '../written-context.js';

export function authoredText(node: ts.Node): string {
  const sourceFile = node.getSourceFile();
  const end = node.getEnd();
  let from = node.getStart(sourceFile);
  let out = '';
  for (const { at, length } of projectedSpans.get(sourceFile) ?? []) {
    if (at < from || at + length > end) continue;
    out += writtenRange(sourceFile, from, at);
    from = at + length;
  }
  return (out + writtenRange(sourceFile, from, end)).replace(/\s+/g, ' ');
}
