import { API } from 'typescript/sync';
import type { LineAndCharacter, ScriptKind, ScriptTarget, SourceFile } from 'typescript/ast';

let shared: API | undefined;

export function sharedApi(): API {
  shared ??= new API();
  return shared;
}

export function closeSharedApi(): void {
  shared?.close();
  shared = undefined;
}

export function createSourceFile(
  fileName: string,
  sourceText: string,
  _languageVersion?: ScriptTarget,
  _setParentNodes?: boolean,
  scriptKind?: ScriptKind,
): SourceFile {
  const options = scriptKind === undefined ? undefined : { scriptKind };
  return sharedApi().createSourceFile(fileName, sourceText, options).sourceFile;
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
