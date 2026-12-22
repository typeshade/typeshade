import ts from 'typescript';
import { markProjectedAnnotations } from '../abstract-const.js';
import type { ProjectedInsertions } from '../abstract-const/projected-readers.js';
import type { LinkedFile } from '../link/types.js';

export function ownSourceFile(
  file: LinkedFile,
  projected: ProjectedInsertions | undefined,
): ts.SourceFile {
  const own = ts.createSourceFile(
    file.name,
    file.sourceFile.text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const insertions = projected?.(file.name);
  if (insertions !== undefined)
    markProjectedAnnotations(own, insertions.starts, insertions.lengths);
  return own;
}
