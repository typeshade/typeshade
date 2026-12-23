import type { Node, SourceFile } from 'typescript/ast';

const forgetters: ((sourceFile: SourceFile) => void)[] = [];

export function fileRunTable<V>(): WeakMap<SourceFile, V> {
  const table = new WeakMap<SourceFile, V>();
  forgetters.push((sourceFile) => table.delete(sourceFile));
  return table;
}

export interface NodeRunTable<K extends Node, V> {
  get(node: K): V | undefined;
  has(node: K): boolean;
  set(node: K, value: V): void;
}

export function nodeRunTable<K extends Node, V>(): NodeRunTable<K, V> {
  const byFile = fileRunTable<Map<K, V>>();
  const own = (node: K): Map<K, V> => {
    const sourceFile = node.getSourceFile();
    let table = byFile.get(sourceFile);
    if (table === undefined) byFile.set(sourceFile, (table = new Map()));
    return table;
  };
  return {
    get: (node) => byFile.get(node.getSourceFile())?.get(node),
    has: (node) => byFile.get(node.getSourceFile())?.has(node) === true,
    set: (node, value) => void own(node).set(node, value),
  };
}

export interface NodeRunSet<K extends Node> {
  add(node: K): void;
  has(node: K): boolean;
}

export function nodeRunSet<K extends Node>(): NodeRunSet<K> {
  const table = nodeRunTable<K, true>();
  return { add: (node) => table.set(node, true), has: (node) => table.has(node) };
}

export function forgetRunState(sourceFile: SourceFile): void {
  for (const forget of forgetters) forget(sourceFile);
}
