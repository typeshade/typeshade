import type ts from 'typescript';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { pushDiag } from '../push-diag.js';

export function refuseEndlessCopies(
  shown: string,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  made: 'function' | 'literal' = 'function',
): undefined {
  const how =
    made === 'function'
      ? 'through the functions it is handed, with a function made anew for each call'
      : 'with a type that holds an object literal made anew for each call';
  const remedy =
    made === 'function'
      ? ''
      : ' Give the literal an interface as its written type: const o: M = { … }.';
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"${shown}" calls itself, ${how}, so there is no last copy of it to compile. This is not ` +
      `supported yet (change 0163).${remedy}`,
    TS_CODES.RECURSION,
  );
  return undefined;
}
