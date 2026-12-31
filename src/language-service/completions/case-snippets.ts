import type { Node, SourceFile, SwitchStatement } from 'typescript/ast';
import { isSwitchStatement } from 'typescript/ast/is';

// Why: TypeScript offers one snippet for all cases of a switch over a union of literals. It reads
// the auto-import index for that, which a synthetic program does not have, and it throws.
export const wantsAutoImports = (error: unknown): boolean =>
  error instanceof Error && error.message.includes('is not prepared for auto-imports');

const WORD_AT_THE_END = /[\w$]*$/;

function switchBefore(sourceFile: SourceFile, offset: number): SwitchStatement | undefined {
  let last: SwitchStatement | undefined;
  const visit = (node: Node): undefined => {
    if (node.getStart(sourceFile) >= offset) return undefined;
    if (isSwitchStatement(node) && node.caseBlock.getStart(sourceFile) < offset) {
      const between = sourceFile.text.slice(node.end, offset).replace(WORD_AT_THE_END, '');
      if (between.trim() === '') last = node;
    }
    node.forEachChild(visit);
    return undefined;
  };
  visit(sourceFile);
  return last;
}

export function withoutCaseSnippets(
  sourceFile: SourceFile | undefined,
  offset: number,
): { readonly text: string; readonly offset: number } | undefined {
  const found = sourceFile && switchBefore(sourceFile, offset);
  if (found === undefined) return undefined;
  const { text } = sourceFile!;
  const [start, end] = [found.expression.getStart(sourceFile), found.expression.end];
  const wider = `true as boolean ? (${text.slice(start, end)}) : []`;
  return {
    text: text.slice(0, start) + wider + text.slice(end),
    offset: offset + wider.length - (end - start),
  };
}
