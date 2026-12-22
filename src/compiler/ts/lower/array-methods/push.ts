import type { Node, SourceFile } from 'typescript/ast';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { makeDiagnostic } from '../../diagnostic.js';
import { type TsCode } from '../../codes.js';

export function push(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  message: string,
  code: TsCode,
): undefined {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
  return undefined;
}
