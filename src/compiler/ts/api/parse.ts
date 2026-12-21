import type { LineAndCharacter, ScriptKind, ScriptTarget, SourceFile } from 'typescript/ast';
import { sharedApi } from './session.js';

export function createSourceFile(
  fileName: string,
  sourceText: string,
  _languageVersion?: ScriptTarget,
  _setParentNodes?: boolean,
  scriptKind?: ScriptKind,
): SourceFile {
  const options = scriptKind === undefined ? undefined : { scriptKind };
  const retained = sharedApi().createSourceFile(fileName, sourceText, options);
  retained.dispose();
  return retained.sourceFile;
}

export function getLineAndCharacterOfPosition(
  sourceFile: SourceFile,
  position: number,
): LineAndCharacter {
  return sourceFile.getLineAndCharacterOfPosition(position);
}

export function getPositionOfLineAndCharacter(
  sourceFile: SourceFile,
  line: number,
  character: number,
): number {
  return sourceFile.getPositionOfLineAndCharacter(line, character);
}
