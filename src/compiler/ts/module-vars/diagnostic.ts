import type { Node, SourceFile } from 'typescript/ast';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';

export const diag = (sourceFile: SourceFile, node: Node, message: string): TsCompilerDiagnostic =>
  makeDiagnostic(sourceFile, node, message, TS_CODES.MODULE_VAR);
