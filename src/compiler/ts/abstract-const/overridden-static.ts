import type { Expression, Node, SourceFile } from 'typescript/ast';
import { isExpression, isIdentifier } from 'typescript/ast/is';
import { abstractTreeOf } from '../abstract-const.js';
import { fileRunTable } from '../source-file/run-state.js';
import type { AbstractConst } from './types.js';

const overriddenReads = fileRunTable<Set<Node>>();

export function markOverriddenStatic(read: Node): void {
  const file = read.getSourceFile();
  const reads = overriddenReads.get(file) ?? new Set();
  overriddenReads.set(file, reads.add(read));
}

export function resetOverriddenStatics(sourceFile: SourceFile): void {
  overriddenReads.delete(sourceFile);
}

function madeFrom(constant: AbstractConst, overridden: ReadonlySet<Node>): boolean {
  return (
    holds(constant.nameNode.parent, overridden) ||
    constant.sources.some((source) => madeFrom(source, overridden))
  );
}

function holds(node: Node, overridden: ReadonlySet<Node>): boolean {
  if (overridden.has(node)) return true;
  if (isIdentifier(node)) {
    return abstractTreeOf(node)?.reads.some((read) => madeFrom(read, overridden)) === true;
  }
  return node.forEachChild((child) => holds(child, overridden)) === true;
}

export function readsOverriddenStatic(node: Node): boolean {
  const overridden = overriddenReads.get(node.getSourceFile());
  return overridden !== undefined && holds(node, overridden);
}

export function besideOverriddenStatic(node: Expression): boolean {
  if (!overriddenReads.has(node.getSourceFile())) return false;
  let whole: Node = node;
  while (whole.parent !== undefined && isExpression(whole.parent)) whole = whole.parent;
  return readsOverriddenStatic(whole);
}
