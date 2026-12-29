import type { Node, SourceFile } from 'typescript/ast';
import { isElementAccessExpression, isForOfStatement } from 'typescript/ast/is';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import type { Call, Fn } from './writes.js';

type Span = Stmt['span'];

export function callSpanIn(e: Expr, wanted: (call: Call) => boolean): Span {
  let found: Span;
  eachExpr(e, (x) => {
    if (x.op === 'call' && x.span !== undefined && wanted(x)) found ??= x.span;
  });
  return found;
}

export function callSpanInBody(body: readonly Stmt[], wanted: (call: Call) => boolean): Span {
  let found: Span;
  const visit = (s: Stmt): void => {
    eachStmtExpr(
      s,
      (e) => {
        const isWhole = s.s === 'call' && e.op === 'call' && wanted(e);
        found ??= callSpanIn(e, wanted) ?? (isWhole ? s.span : undefined);
      },
      visit,
    );
  };
  body.forEach(visit);
  return found;
}

export const textAt = (span: Span, { sourceFile }: Fn): string =>
  span === undefined
    ? 'A call'
    : sourceFile.text
        .slice(span.start, span.start + span.length)
        .replace(/\s+/g, ' ')
        .replace(/;$/, '');

function around<T extends Node>(
  span: Span,
  sourceFile: SourceFile,
  as: (n: Node, start: number) => T | undefined,
): readonly T[] {
  const found: T[] = [];
  if (span === undefined) return found;
  const visit = (n: Node): void => {
    if (n.pos > span.start || n.end < span.start + span.length) return;
    const wanted = as(n, span.start);
    if (wanted !== undefined) found.push(wanted);
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return found;
}

function indexesAround(e: Expr, span: Span): number {
  let count = 0;
  eachExpr(e, (x) => {
    if (x.op === 'index' && callSpanIn(x.idx, (call) => call.span === span) !== undefined) count++;
  });
  return count;
}

export function listReadAt(idx: Expr, span: Span, sourceFile: SourceFile): string {
  const reads = around(span, sourceFile, (n, start) =>
    isElementAccessExpression(n) && n.argumentExpression.pos <= start ? n : undefined,
  );
  return reads.at(-1 - indexesAround(idx, span))?.expression.getText(sourceFile) ?? 'the list';
}

export const listWalkedAt = (span: Span, sourceFile: SourceFile): string =>
  around(span, sourceFile, (n) => (isForOfStatement(n) ? n : undefined))
    .at(-1)
    ?.expression.getText(sourceFile) ?? 'the list';
