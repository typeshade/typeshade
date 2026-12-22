import type { Node } from 'typescript/ast';
import type { TsCode } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { ProgramFile } from './types.js';

export function diagnosticInFile(
  file: Pick<ProgramFile, 'name' | 'sf'>,
  node: Node | undefined,
  message: string,
  code: TsCode,
): TsCompilerDiagnostic {
  return { ...makeDiagnostic(file.sf, node, message, code), fileName: file.name };
}
