import type { SourceFile } from 'typescript/ast';
import { fileRunTable } from '../source-file/run-state.js';

const REFUSED_TYPES = fileRunTable<Set<string>>();

export function setRefusedGenerics(sourceFile: SourceFile, names: ReadonlySet<string>): void {
  REFUSED_TYPES.set(sourceFile, new Set([...(REFUSED_TYPES.get(sourceFile) ?? []), ...names]));
}

export function refuseTypeName(sourceFile: SourceFile, name: string): void {
  const names = REFUSED_TYPES.get(sourceFile) ?? new Set<string>();
  names.add(name);
  REFUSED_TYPES.set(sourceFile, names);
}

export const refusedTypesOf = (sourceFile: SourceFile): ReadonlySet<string> | undefined =>
  REFUSED_TYPES.get(sourceFile);

const COLLIDING = fileRunTable<Set<string>>();

export function markCollidingName(sourceFile: SourceFile, name: string): void {
  const names = COLLIDING.get(sourceFile) ?? new Set<string>();
  names.add(name);
  COLLIDING.set(sourceFile, names);
}

export const isCollidingName = (sourceFile: SourceFile, name: string): boolean =>
  COLLIDING.get(sourceFile)?.has(name) === true;
