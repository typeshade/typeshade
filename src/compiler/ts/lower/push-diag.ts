import type { Node, SourceFile } from 'typescript/ast';
import type { TsCode } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';

export function pushDiag(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  message: string,
  code: TsCode,
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
}
