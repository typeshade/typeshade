import type { Node, SourceFile } from 'typescript/ast';
import { isFunctionDeclaration } from 'typescript/ast/is';
import { stageCallOf } from '../stage-call.js';

export function entryDeclaration(sourceFile: SourceFile, name: string): Node | undefined {
  return sourceFile.statements.find(
    (st) =>
      (isFunctionDeclaration(st) && st.name?.text === name) ||
      stageCallOf(st)?.declaration.name.text === name,
  );
}
