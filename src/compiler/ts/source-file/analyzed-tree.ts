import type { SourceFile } from 'typescript/ast';
import type { CompileTsSourceResult } from '../source-file.js';

const trees = new WeakMap<CompileTsSourceResult, SourceFile>();

export function recordAnalyzedTree(result: CompileTsSourceResult, tree: SourceFile): void {
  trees.set(result, tree);
}

export function analyzedTreeOf(result: CompileTsSourceResult): SourceFile {
  const tree = trees.get(result);
  if (tree === undefined) throw new Error('No tree was recorded for this compile result.');
  return tree;
}
