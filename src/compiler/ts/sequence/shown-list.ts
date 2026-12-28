import type { Node, SourceFile } from 'typescript/ast';
import { isElementAccessExpression, isForOfStatement } from 'typescript/ast/is';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import type { Call, Fn } from './writes.js';

type Span = Stmt['span'];

export function callSpanIn(e: Expr, wanted: (call: Call) => boolean = () => true): Span {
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

function innermost<T extends Node>(
  span: Span,
  sourceFile: SourceFile,
  holds: (n: Node, start: number) => T | undefined,
): T | undefined {
  if (span === undefined) return undefined;
  let found: T | undefined;
  const visit = (n: Node): void => {
    if (n.pos > span.start || n.end < span.start + span.length) return;
    found = holds(n, span.start) ?? found;
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return found;
}

export const listReadAt = (span: Span, sourceFile: SourceFile): string =>
  innermost(span, sourceFile, (n, start) =>
    isElementAccessExpression(n) && n.argumentExpression.pos <= start ? n : undefined,
  )?.expression.getText(sourceFile) ?? 'the list';

export const listWalkedAt = (span: Span, sourceFile: SourceFile): string =>
  innermost(span, sourceFile, (n) => (isForOfStatement(n) ? n : undefined))?.expression.getText(
    sourceFile,
  ) ?? 'the list';
