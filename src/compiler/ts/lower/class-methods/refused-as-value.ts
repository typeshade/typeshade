import type { Node, SourceFile } from 'typescript/ast';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';

export function refusedAsValue(
  at: Node,
  sourceFile: SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
): boolean {
  const start = at.getStart(sourceFile);
  return diagnostics.some(
    (d) =>
      d.code === TS_CODES.CLASS_MEMBER && d.start === start && d.length === at.getEnd() - start,
  );
}
