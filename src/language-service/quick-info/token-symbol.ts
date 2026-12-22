import type { Node } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import { isRemoteNode, type Symbol } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';

const KEYWORDS_OF_A_DECLARATION: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.ClassKeyword,
  SyntaxKind.FunctionKeyword,
  SyntaxKind.EqualsGreaterThanToken,
]);

export function symbolAtToken(view: ProgramView, node: Node): Symbol | undefined {
  if (isRemoteNode(node)) return view.checker.getSymbolAtLocation(node);
  if (node.kind === SyntaxKind.ConstructorKeyword && isRemoteNode(node.parent.parent)) {
    return view.checker.getSymbolOfNode(node.parent.parent);
  }
  return KEYWORDS_OF_A_DECLARATION.has(node.kind) && isRemoteNode(node.parent)
    ? view.checker.getSymbolOfNode(node.parent)
    : undefined;
}
