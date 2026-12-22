import type { SourceFile } from 'typescript/ast';
import { fileRunTable } from '../source-file/run-state.js';

const kindlessModuleConsts = fileRunTable<Set<string>>();

export function isKindlessModuleConst(sourceFile: SourceFile | undefined, name: string): boolean {
  return sourceFile !== undefined && kindlessModuleConsts.get(sourceFile)?.has(name) === true;
}

export function markKindlessModuleConst(sourceFile: SourceFile, name: string): void {
  let names = kindlessModuleConsts.get(sourceFile);
  if (names === undefined) kindlessModuleConsts.set(sourceFile, (names = new Set()));
  names.add(name);
}
