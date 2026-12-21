import type { Node, SourceFile } from 'typescript/ast';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { makeDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';

export const pushDiag = (
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  message: string,
  code: (typeof TS_CODES)[keyof typeof TS_CODES] = TS_CODES.TYPE_MISMATCH,
): void => {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
};
