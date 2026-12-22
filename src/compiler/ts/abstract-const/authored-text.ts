import type { Node } from 'typescript/ast';
import { projectedSpansOf } from './projected.js';
import { writtenRange } from '../written-context.js';

export function authoredText(node: Node): string {
  const sourceFile = node.getSourceFile();
  const end = node.getEnd();
  let from = node.getStart(sourceFile);
  let out = '';
  for (const { at, length } of projectedSpansOf(sourceFile)) {
    if (at < from || at + length > end) continue;
    out += writtenRange(sourceFile, from, at);
    from = at + length;
  }
  return (out + writtenRange(sourceFile, from, end)).replace(/\s+/g, ' ');
}
