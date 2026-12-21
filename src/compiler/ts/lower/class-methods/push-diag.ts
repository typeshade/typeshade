import { ts } from '../../api/index.js';
import type { TsCompilerDiagnostic } from '../../source-file.js';
import { TS_CODES, type TsCode } from '../../codes.js';
import { makeDiagnostic } from '../../diagnostic.js';

export function pushDiag(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: ts.SourceFile,
  node: ts.Node,
  message: string,
  code: TsCode = TS_CODES.CLASS_MEMBER,
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
}
