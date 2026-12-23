import type { SourceFile } from 'typescript/ast';
import type { FuncDecl, StructDecl } from '../../../core/ir/nodes.js';
import { interstageMismatches } from '../../../core/passes/lint/rules/interstage-io.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText } from '../written-context.js';
import { entryDeclaration } from './entry-declaration.js';

export const interstageDiagnostics = (
  sourceFile: SourceFile,
  structs: readonly StructDecl[],
  funcs: readonly FuncDecl[],
): TsCompilerDiagnostic[] =>
  interstageMismatches(structs, funcs, authorTypeText).map((m) =>
    makeDiagnostic(
      sourceFile,
      entryDeclaration(sourceFile, m.fragment),
      m.message,
      TS_CODES.STRUCT_FIELD,
    ),
  );
