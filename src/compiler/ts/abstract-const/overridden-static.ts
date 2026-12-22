import ts from 'typescript';
import { abstractTreeOf } from '../abstract-const.js';
import type { AbstractConst } from './types.js';

const overriddenReads = new WeakMap<ts.SourceFile, Set<ts.Node>>();

export function markOverriddenStatic(read: ts.Node): void {
  const file = read.getSourceFile();
  const reads = overriddenReads.get(file) ?? new Set();
  overriddenReads.set(file, reads.add(read));
}

export function resetOverriddenStatics(sourceFile: ts.SourceFile): void {
  overriddenReads.delete(sourceFile);
}

function madeFrom(constant: AbstractConst, overridden: ReadonlySet<ts.Node>): boolean {
  return (
    holds(constant.nameNode.parent, overridden) ||
    constant.sources.some((source) => madeFrom(source, overridden))
  );
}

function holds(node: ts.Node, overridden: ReadonlySet<ts.Node>): boolean {
  if (overridden.has(node)) return true;
  if (ts.isIdentifier(node)) {
    return abstractTreeOf(node)?.reads.some((read) => madeFrom(read, overridden)) === true;
  }
  return ts.forEachChild(node, (child) => holds(child, overridden)) === true;
}

export function readsOverriddenStatic(node: ts.Node): boolean {
  const overridden = overriddenReads.get(node.getSourceFile());
  return overridden !== undefined && holds(node, overridden);
}

export function besideOverriddenStatic(node: ts.Expression): boolean {
  if (!overriddenReads.has(node.getSourceFile())) return false;
  let whole: ts.Node = node;
  while (whole.parent !== undefined && ts.isExpression(whole.parent)) whole = whole.parent;
  return readsOverriddenStatic(whole);
}
