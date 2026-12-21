import { SyntaxKind, TokenFlags } from "typescript/ast";
import type { Node, SourceFile } from "typescript/ast";
import {
  isJSDoc,
  isRegularExpressionLiteral,
  isStringLiteralLikeNode,
  isTemplateLiteralToken,
} from "typescript/ast/is";
import {
  getLeadingCommentRanges,
  getTrailingCommentRanges,
} from "typescript/ast/scanner";
import { slotAt } from "./slot-at.js";

export type CompletionContext =
  | { readonly kind: "comment" }
  | { readonly kind: "string"; readonly literal: Node }
  | { readonly kind: "code"; readonly slot: Node };

function isInCommentAt(
  text: string,
  triviaStart: number,
  pos: number,
): boolean {
  const ranges = [
    ...(getLeadingCommentRanges(text, triviaStart) ?? []),
    ...(getTrailingCommentRanges(text, triviaStart) ?? []),
  ];
  return ranges.some((range) => {
    if (pos <= range.pos) return false;
    if (range.kind === SyntaxKind.SingleLineCommentTrivia)
      return pos <= range.end;
    const closed = text.startsWith("*/", range.end - 2);
    return closed ? pos < range.end : pos <= range.end;
  });
}

function triviaStartAt(
  slot: Node,
  sourceFile: SourceFile,
  pos: number,
): number {
  let start = slot.getFullStart();
  let node = slot;
  for (;;) {
    let holder: Node | undefined;
    for (const child of node.getChildren(sourceFile)) {
      if (isJSDoc(child)) continue;
      if (child.getEnd() <= pos) start = child.getEnd();
      else if (child.getFullStart() <= pos) {
        holder = child;
        break;
      }
    }
    if (holder === undefined) return start;
    node = holder;
  }
}

export function contextAt(
  sourceFile: SourceFile,
  offset: number,
): CompletionContext {
  const slot = slotAt(sourceFile, offset);
  if (
    isInCommentAt(
      sourceFile.text,
      triviaStartAt(slot, sourceFile, offset),
      offset,
    )
  ) {
    return { kind: "comment" };
  }
  const start = slot.getStart(sourceFile);
  if (
    (isStringLiteralLikeNode(slot) ||
      isTemplateLiteralToken(slot) ||
      isRegularExpressionLiteral(slot)) &&
    start < offset
  ) {
    const inside =
      offset < slot.getEnd() ||
      (slot.tokenFlags & TokenFlags.Unterminated) !== 0;
    if (inside) return { kind: "string", literal: slot };
  }
  return { kind: "code", slot };
}
