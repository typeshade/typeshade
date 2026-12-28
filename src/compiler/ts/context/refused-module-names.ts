import type { SourceFile } from 'typescript/ast';
import { fileRunTable } from '../source-file/run-state.js';

const REFUSED_MODULE_NAMES = fileRunTable<Set<string>>();

export function refuseModuleName(sourceFile: SourceFile, name: string): void {
  const names = REFUSED_MODULE_NAMES.get(sourceFile) ?? new Set<string>();
  names.add(name);
  REFUSED_MODULE_NAMES.set(sourceFile, names);
}

export function forgetRefusedModuleName(sourceFile: SourceFile, name: string): void {
  REFUSED_MODULE_NAMES.get(sourceFile)?.delete(name);
}

export const refusedModuleNames = (sourceFile: SourceFile): ReadonlySet<string> =>
  REFUSED_MODULE_NAMES.get(sourceFile) ?? new Set();
