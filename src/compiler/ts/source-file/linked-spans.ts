import ts from 'typescript';
import type { SourceSpan } from '../../../core/ir/span.js';
import { markProjectedAnnotations, projectedAnnotationStarts } from '../abstract-const.js';
import type { LinkedProgram } from '../link/types.js';
import { normalizeSourcePath } from '../specifier.js';

export function markLinkedProjections(
  sourceFile: ts.SourceFile,
  entry: ts.SourceFile,
  linked: LinkedProgram,
  projected: ((fileName: string) => readonly number[] | undefined) | undefined,
): void {
  const entryName = normalizeSourcePath(entry.fileName);
  const startsOf = new Map<string, ReadonlySet<number> | undefined>();
  const starts = (fileName: string): ReadonlySet<number> | undefined => {
    const name = normalizeSourcePath(fileName);
    if (!startsOf.has(name)) {
      const own = name === entryName ? projectedAnnotationStarts(entry) : undefined;
      const read = own ?? projected?.(name);
      startsOf.set(name, read === undefined ? undefined : new Set(read));
    }
    return startsOf.get(name);
  };
  if (projectedAnnotationStarts(entry) === undefined && projected === undefined) return;
  const marks = new Map<number, number>();
  const consider = (at: number, end: number): void => {
    if (at < 0 || marks.has(at)) return;
    const m = linked.map(at, at + 1);
    if (m !== undefined && starts(m.file.name)?.has(m.start) === true) marks.set(at, end - at);
  };
  const visit = (n: ts.Node): void => {
    const typed = n as { readonly type?: ts.TypeNode; readonly name?: ts.Node };
    if (typed.type !== undefined && ts.isTypeNode(typed.type)) {
      const end = typed.type.getEnd();
      if (typed.name !== undefined) consider(typed.name.getEnd(), end);
      consider(sourceFile.text.lastIndexOf(':', typed.type.getStart(sourceFile)), end);
    }
    ts.forEachChild(n, visit);
  };
  visit(sourceFile);
  if (marks.size > 0) {
    const sorted = [...marks.entries()].sort((a, b) => a[0] - b[0]);
    markProjectedAnnotations(
      sourceFile,
      sorted.map(([at]) => at),
      sorted.map(([, length]) => length),
    );
  }
}

export function remapSpans(linked: LinkedProgram, roots: readonly object[]): void {
  const seen = new WeakSet<object>();
  const mapSpan = (span: SourceSpan): SourceSpan => {
    if (span.file !== linked.fileName) return span;
    const m = linked.map(span.start, span.start + span.length);
    if (m === undefined) return span;
    const s = m.file.sourceFile.getLineAndCharacterOfPosition(m.start);
    const e = m.file.sourceFile.getLineAndCharacterOfPosition(m.end);
    return {
      file: m.file.name,
      start: m.start,
      length: m.end - m.start,
      line: s.line,
      character: s.character,
      endLine: e.line,
      endCharacter: e.character,
    };
  };
  const visit = (value: unknown): void => {
    if (value === null || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      for (const v of value) visit(v);
      return;
    }
    const o = value as Record<string, unknown>;
    for (const k of Object.keys(o)) {
      const v = o[k];
      if ((k === 'span' || k === 'nameSpan') && isSourceSpan(v)) {
        o[k] = mapSpan(v);
        continue;
      }
      visit(v);
    }
  };
  for (const r of roots) visit(r);
}

const isSourceSpan = (v: unknown): v is SourceSpan =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as SourceSpan).file === 'string' &&
  typeof (v as SourceSpan).start === 'number' &&
  typeof (v as SourceSpan).length === 'number';
