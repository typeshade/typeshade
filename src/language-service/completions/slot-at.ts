import { LanguageVariant, SyntaxKind } from "typescript/ast";
import type { Node, SourceFile } from "typescript/ast";
import { createScanner } from "typescript/ast/scanner";

function rightmostLeaf(node: Node): Node {
  for (;;) {
    let last: Node | undefined;
    node.forEachChild((child) => {
      last = child;
    });
    if (last === undefined) return node;
    node = last;
  }
}

function isTriviaOnly(text: string, start: number, end: number): boolean {
  const scanner = createScanner(
    false,
    LanguageVariant.Standard,
    text,
    start,
    end - start,
  );
  for (
    let kind = scanner.scan();
    kind !== SyntaxKind.EndOfFile;
    kind = scanner.scan()
  ) {
    if (kind < SyntaxKind.FirstTriviaToken || kind > SyntaxKind.LastTriviaToken)
      return false;
  }
  return true;
}

function endsInMissingNodeBefore(
  node: Node,
  sourceFile: SourceFile,
  pos: number,
): boolean {
  const end = node.getEnd();
  if (end > pos) return false;
  const leaf = rightmostLeaf(node);
  if (leaf.getFullStart() !== leaf.getEnd() || leaf.getEnd() !== end)
    return false;
  return isTriviaOnly(sourceFile.text, end, pos);
}

export function slotAt(sourceFile: SourceFile, pos: number): Node {
  let node: Node = sourceFile;
  for (;;) {
    let inside: Node | undefined;
    let prev: Node | undefined;
    let before: Node | undefined;
    let last: Node | undefined;
    node.forEachChild((child) => {
      const fullStart = child.getFullStart();
      const start = child.getStart(sourceFile);
      const end = child.getEnd();
      if (inside === undefined && start < pos && pos <= end) inside = child;
      if (start < pos && end <= pos) prev = child;
      if (before === undefined && fullStart <= pos && pos <= start)
        before = child;
      if (fullStart <= pos) last = child;
    });
    const next =
      inside ??
      (prev !== undefined && endsInMissingNodeBefore(prev, sourceFile, pos)
        ? prev
        : undefined) ??
      before ??
      (last !== undefined && last.getFullStart() === last.getEnd()
        ? last
        : undefined);
    if (next === undefined) return node;
    node = next;
  }
}
