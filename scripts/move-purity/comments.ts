import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import { getLeadingCommentRanges, getTrailingCommentRanges } from 'typescript/ast/scanner';
import type { CommentRange } from 'typescript/ast/scanner';
import { normalizeLineEndings } from './units.js';

export interface FileComment {
  readonly text: string;
  readonly path: string;
  readonly line: number;
  readonly pos: number;
}

const isJSDocNode = (node: Node): boolean =>
  node.kind >= SyntaxKind.FirstJSDocNode && node.kind <= SyntaxKind.LastJSDocNode;

export function fileComments(source: SourceFile, path: string): FileComment[] {
  const text = source.text;
  const seen = new Set<number>();
  const comments: FileComment[] = [];
  const take = (ranges: readonly CommentRange[] | undefined): void => {
    for (const range of ranges ?? []) {
      if (seen.has(range.pos)) continue;
      seen.add(range.pos);
      comments.push({
        text: normalizeLineEndings(text.slice(range.pos, range.end)),
        path,
        line: source.getLineAndCharacterOfPosition(range.pos).line + 1,
        pos: range.pos,
      });
    }
  };
  const visit = (node: Node): void => {
    if (isJSDocNode(node)) return;
    const children = node.getChildren(source);
    if (children.length === 0) {
      take(getLeadingCommentRanges(text, node.getFullStart()));
      take(getTrailingCommentRanges(text, node.getEnd()));
    }
    for (const child of children) visit(child);
  };
  visit(source);
  return comments;
}
