import ts from 'typescript';
import type { TsCompilerDiagnostic } from '../../source-file.js';
import { makeDiagnostic } from '../../diagnostic.js';
import { type TsCode } from '../../codes.js';

export function push(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: ts.SourceFile,
  node: ts.Node,
  message: string,
  code: TsCode,
): undefined {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
  return undefined;
}
