import type { SourceFile } from 'typescript/ast';

const REFUSED_MODULE_NAMES = new WeakMap<SourceFile, Set<string>>();

export function refuseModuleName(sourceFile: SourceFile, name: string): void {
  const names = REFUSED_MODULE_NAMES.get(sourceFile) ?? new Set<string>();
  names.add(name);
  REFUSED_MODULE_NAMES.set(sourceFile, names);
}

export const refusedModuleNames = (sourceFile: SourceFile): ReadonlySet<string> =>
  REFUSED_MODULE_NAMES.get(sourceFile) ?? new Set();
