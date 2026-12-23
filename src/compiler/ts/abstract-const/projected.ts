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
