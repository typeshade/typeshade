import type ts from 'typescript';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { pushDiag } from '../push-diag.js';

export function refuseEndlessCopies(
  shown: string,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"${shown}" calls itself, through the functions it is handed, with a function made anew for ` +
      `each call, so there is no last copy of it to compile. This is not supported yet ` +
      `(change 0163).`,
    TS_CODES.RECURSION,
  );
}
