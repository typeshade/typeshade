import type { Node, SourceFile, VariableStatement } from 'typescript/ast';
import { isVariableStatement } from 'typescript/ast/is';

const REFUSED = new WeakMap<SourceFile, Set<Node>>();

export function markRefused(sourceFile: SourceFile, node: Node): void {
  const refused = REFUSED.get(sourceFile) ?? new Set<Node>();
  refused.add(node);
  REFUSED.set(sourceFile, refused);
}

export function forgetRefusals(sourceFile: SourceFile): void {
  REFUSED.delete(sourceFile);
}

export function refusedNodesOf(sourceFile: SourceFile): Node[] {
  return [...(REFUSED.get(sourceFile) ?? [])];
}

export function refusedBySemantics(node: Node): boolean {
  return REFUSED.get(node.getSourceFile())?.has(node) ?? false;
}

export function refusalWithin(node: Node): boolean {
  for (const refused of REFUSED.get(node.getSourceFile()) ?? []) {
    if (isVariableStatement(refused)) continue;
    if (refused.pos >= node.pos && refused.end <= node.end) return true;
  }
  return false;
}

export function refusedVars(sourceFile: SourceFile): VariableStatement[] {
  return refusedNodesOf(sourceFile).filter(isVariableStatement);
}

export function carryRefusals(
  from: SourceFile,
  to: SourceFile,
  map: (start: number, end: number) => { readonly start: number; readonly end: number } | undefined,
): void {
  for (const node of REFUSED.get(from) ?? []) {
    const at = map(node.getStart(from), node.getEnd());
    if (at === undefined) continue;
    let found: Node | undefined;
    const find = (n: Node): void => {
      if (found !== undefined || n.getStart(to) > at.start || n.getEnd() < at.end) return;
      if (n.kind === node.kind && n.getStart(to) === at.start && n.getEnd() === at.end) found = n;
      else n.forEachChild(find);
    };
    to.forEachChild(find);
    if (found !== undefined) markRefused(to, found);
  }
}
