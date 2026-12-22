import type { SourceFile } from 'typescript/ast';

type ProjectedSpan = { readonly at: number; readonly length: number };

const projectedAnnotations = new WeakMap<SourceFile, ReadonlySet<number>>();
const projectedSpans = new WeakMap<SourceFile, readonly ProjectedSpan[]>();

export function markProjectedAnnotations(
  sourceFile: SourceFile,
  starts: readonly number[] | undefined,
  lengths?: readonly number[],
): void {
  if (starts === undefined) projectedAnnotations.delete(sourceFile);
  else projectedAnnotations.set(sourceFile, new Set(starts));
  if (starts === undefined || lengths === undefined) projectedSpans.delete(sourceFile);
  else
    projectedSpans.set(
      sourceFile,
      starts.map((at, i) => ({ at, length: lengths[i] ?? 0 })),
    );
}

export function projectedAnnotationStarts(sourceFile: SourceFile): ReadonlySet<number> | undefined {
  return projectedAnnotations.get(sourceFile);
}

export function projectedSpansOf(sourceFile: SourceFile): readonly ProjectedSpan[] {
  return projectedSpans.get(sourceFile) ?? [];
}

const projectedReaders = new WeakMap<
  (fileName: string) => string | undefined,
  (fileName: string) => readonly number[] | undefined
>();

export function markProjectedReader(
  readDocument: (fileName: string) => string | undefined,
  offsets: (fileName: string) => readonly number[] | undefined,
): void {
  projectedReaders.set(readDocument, offsets);
}

export function projectedReaderOf(
  readDocument: (fileName: string) => string | undefined,
): ((fileName: string) => readonly number[] | undefined) | undefined {
  return projectedReaders.get(readDocument);
}
