import type { Node, SourceFile } from 'typescript/ast';
import { isFunctionDeclaration } from 'typescript/ast/is';
import type { FuncDecl, StructDecl } from '../../../core/ir/nodes.js';
import { interstageMismatches } from '../../../core/passes/lint/rules/interstage-io.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { stageCallOf } from '../stage-call.js';
import { authorTypeText } from '../written-context.js';

export function entryDeclaration(sourceFile: SourceFile, name: string): Node | undefined {
  return sourceFile.statements.find(
    (st) =>
      (isFunctionDeclaration(st) && st.name?.text === name) ||
      stageCallOf(st)?.declaration.name.text === name,
  );
}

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
