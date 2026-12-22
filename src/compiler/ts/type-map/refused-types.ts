import type { SourceFile } from 'typescript/ast';

const REFUSED_TYPES = new WeakMap<SourceFile, Set<string>>();

export function setRefusedGenerics(sourceFile: SourceFile, names: ReadonlySet<string>): void {
  REFUSED_TYPES.set(sourceFile, new Set(names));
}

export function refuseTypeName(sourceFile: SourceFile, name: string): void {
  const names = REFUSED_TYPES.get(sourceFile) ?? new Set<string>();
  names.add(name);
  REFUSED_TYPES.set(sourceFile, names);
}

export const refusedTypesOf = (sourceFile: SourceFile): ReadonlySet<string> | undefined =>
  REFUSED_TYPES.get(sourceFile);
