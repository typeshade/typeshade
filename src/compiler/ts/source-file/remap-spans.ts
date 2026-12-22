import type { SourceSpan } from '../../../core/ir/span.js';
import type { LinkedProgram } from '../link/types.js';
import { rewriteSpans } from './rewrite-spans.js';

export function remapSpans(linked: LinkedProgram, roots: readonly object[]): void {
  const mapSpan = (span: SourceSpan): SourceSpan => {
    if (span.file !== linked.fileName) return span;
    const m = linked.map(span.start, span.start + span.length);
    if (m === undefined) return span;
    const s = m.file.sourceFile.getLineAndCharacterOfPosition(m.start);
    const e = m.file.sourceFile.getLineAndCharacterOfPosition(m.end);
    return {
      file: m.file.name,
      start: m.start,
      length: m.end - m.start,
      line: s.line,
      character: s.character,
      endLine: e.line,
      endCharacter: e.character,
    };
  };
  rewriteSpans(roots, mapSpan);
}
