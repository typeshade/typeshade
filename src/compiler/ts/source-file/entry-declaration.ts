import ts from 'typescript';
import { stageCallOf } from '../stage-call.js';

export function entryDeclaration(sourceFile: ts.SourceFile, name: string): ts.Node | undefined {
  return sourceFile.statements.find(
    (st) =>
      (ts.isFunctionDeclaration(st) && st.name?.text === name) ||
      stageCallOf(st)?.declaration.name.text === name,
  );
}
