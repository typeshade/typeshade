import { projectedAnnotationStarts } from '../abstract-const.js';
import type { ProjectedInsertions } from '../abstract-const/projected-readers.js';
import type { Node, SourceFile, TypeNode } from 'typescript/ast';
import { isIndexSignatureDeclaration, isTypeNode } from 'typescript/ast/is';
import type { LinkedProgram } from '../link/types.js';
import { normalizeSourcePath } from '../specifier.js';
import type { ProjectedAnnotations } from './program-types.js';

export function linkedProjectionOf(
  sourceFile: SourceFile,
  entry: SourceFile,
  linked: LinkedProgram,
  projected: ProjectedInsertions | undefined,
): ProjectedAnnotations | undefined {
  const entryName = normalizeSourcePath(entry.fileName);
  const startsOf = new Map<string, ReadonlySet<number> | undefined>();
  const starts = (fileName: string): ReadonlySet<number> | undefined => {
    const name = normalizeSourcePath(fileName);
    if (!startsOf.has(name)) {
      const own = name === entryName ? projectedAnnotationStarts(entry) : undefined;
      const read = own ?? projected?.(name)?.starts;
      startsOf.set(name, read === undefined ? undefined : new Set(read));
    }
    return startsOf.get(name);
  };
  if (projectedAnnotationStarts(entry) === undefined && projected === undefined) return undefined;
  const marks = new Map<number, number>();
  const consider = (at: number, end: number): void => {
    if (at < 0 || marks.has(at)) return;
    const m = linked.map(at, at + 1);
    if (m !== undefined && starts(m.file.name)?.has(m.start) === true) marks.set(at, end - at);
  };
  const visit = (n: Node): void => {
    if (isIndexSignatureDeclaration(n)) consider(n.pos - 1, n.getEnd());
    const typed = n as { readonly type?: TypeNode; readonly name?: Node };
    if (typed.type !== undefined && isTypeNode(typed.type)) {
      const end = typed.type.getEnd();
      if (typed.name !== undefined) consider(typed.name.getEnd(), end);
      consider(sourceFile.text.lastIndexOf(':', typed.type.getStart(sourceFile)), end);
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  if (marks.size === 0) return undefined;
  const sorted = [...marks.entries()].sort((a, b) => a[0] - b[0]);
  return { starts: sorted.map(([at]) => at), lengths: sorted.map(([, length]) => length) };
}
