import type { FunctionLikeDeclaration, SourceFile } from 'typescript/ast';
import { isFunctionDeclaration } from 'typescript/ast/is';
import { stageCallOf } from '../stage-call.js';

export function entryNode(
  sourceFile: SourceFile,
  name: string,
): FunctionLikeDeclaration | undefined {
  for (const st of sourceFile.statements) {
    if (isFunctionDeclaration(st) && st.name?.text === name && st.body !== undefined) return st;
    const call = stageCallOf(st);
    if (call?.declaration.name.text === name) return call.fn;
  }
  return undefined;
}
