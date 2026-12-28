import type { Identifier } from 'typescript/ast';
import { isIdentifier, isQualifiedName } from 'typescript/ast/is';
import type { ProjectedInsertions } from '../abstract-const/projected-readers.js';

export const LIBRARY_SCOPE = 'globalThis';

export type IsInserted = (fileName: string, offset: number) => boolean;

export function insertedBy(
  entry: string,
  own: ReturnType<ProjectedInsertions>,
  projected: ProjectedInsertions | undefined,
): IsInserted {
  return (fileName, offset) => {
    const insertions = fileName === entry ? own : projected?.(fileName);
    if (insertions === undefined) return false;
    const { starts, lengths } = insertions;
    return starts.some((at, i) => offset >= at && offset < at + (lengths[i] ?? 0));
  };
}

export const namesLibraryScope = (id: Identifier): boolean =>
  id.text === LIBRARY_SCOPE &&
  isQualifiedName(id.parent) &&
  id.parent.left === id &&
  isIdentifier(id.parent.right);
