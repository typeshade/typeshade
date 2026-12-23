export type ProjectedInsertions = (
  fileName: string,
) => { readonly starts: readonly number[]; readonly lengths: readonly number[] } | undefined;

const projectedReaders = new WeakMap<
  (fileName: string) => string | undefined,
  ProjectedInsertions
>();

export function markProjectedReader(
  readDocument: (fileName: string) => string | undefined,
  insertions: ProjectedInsertions,
): void {
  projectedReaders.set(readDocument, insertions);
}

export function projectedReaderOf(
  readDocument: ((fileName: string) => string | undefined) | undefined,
): ProjectedInsertions | undefined {
  return readDocument && projectedReaders.get(readDocument);
}
