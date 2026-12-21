import type { Node, ReadonlyTextRange } from 'typescript/ast';

type Placed = { pos: number; end: number };

export function withSourceRange<T extends Node>(node: T, range: ReadonlyTextRange): T {
  const placed = node as T & Placed;
  placed.pos = range.pos;
  placed.end = range.end;
  return node;
}
