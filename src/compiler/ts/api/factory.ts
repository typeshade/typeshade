import { SyntaxKind } from 'typescript/ast';
import * as factory71 from 'typescript/ast/factory';
import type { KeywordExpression, Node, ReadonlyTextRange } from 'typescript/ast';

export const factory = {
  ...factory71,
  createTrue: (): KeywordExpression<SyntaxKind.TrueKeyword> =>
    factory71.createKeywordExpression(SyntaxKind.TrueKeyword),
  createFalse: (): KeywordExpression<SyntaxKind.FalseKeyword> =>
    factory71.createKeywordExpression(SyntaxKind.FalseKeyword),
  createThis: (): KeywordExpression<SyntaxKind.ThisKeyword> =>
    factory71.createKeywordExpression(SyntaxKind.ThisKeyword),
};

type MutableRange = { pos: number; end: number };

export function setTextRange<T extends Node>(node: T, range: ReadonlyTextRange | undefined): T {
  if (range === undefined) return node;
  const target = node as T & MutableRange;
  target.pos = range.pos;
  target.end = range.end;
  return node;
}
