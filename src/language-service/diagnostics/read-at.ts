import type { Node, SourceFile } from 'typescript/ast';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { spanEnd } from './spans.js';

export function readAt(sourceFile: SourceFile, diagnostic: TypeshadeDiagnostic): Node | undefined {
  for (
    let node: Node | undefined = nodeAtPosition(sourceFile, diagnostic.span.start);
    node !== undefined && node.getStart(sourceFile) === diagnostic.span.start;
    node = node.parent
  ) {
    if (node.getEnd() === spanEnd(diagnostic.span)) return node;
  }
  return undefined;
}
