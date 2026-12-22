import ts from 'typescript';
import type { LocalFunction } from './model.js';

type LocalNames = ReadonlyMap<string, string>;

const BLOCK_NAMES = new WeakMap<LocalNames, Map<ts.Node, Map<string, string>>>();

function blockOf(decl: ts.Node): ts.Node | undefined {
  for (let at = decl.parent; at !== undefined; at = at.parent) {
    if (ts.isFunctionLike(at) || ts.isSourceFile(at) || ts.isModuleBlock(at)) return undefined;
    if (ts.isCaseBlock(at)) return at;
    if (ts.isBlock(at)) return ts.isFunctionLike(at.parent) ? undefined : at;
  }
  return undefined;
}

export function bindLocal(alias: Map<string, string>, fn: LocalFunction): void {
  const block = blockOf(fn.decl);
  if (block === undefined) {
    alias.set(fn.localName, fn.stub.name);
    return;
  }
  const blocks = BLOCK_NAMES.get(alias) ?? new Map<ts.Node, Map<string, string>>();
  BLOCK_NAMES.set(alias, blocks);
  const names = blocks.get(block) ?? new Map<string, string>();
  blocks.set(block, names);
  names.set(fn.localName, fn.stub.name);
}

export function aliasAt(alias: Map<string, string>, decl: ts.Node): Map<string, string> {
  const blocks = BLOCK_NAMES.get(alias);
  if (blocks === undefined) return alias;
  const around: LocalNames[] = [];
  for (let at = decl.parent; at !== undefined && !ts.isFunctionLike(at); at = at.parent) {
    const names = blocks.get(at);
    if (names !== undefined) around.unshift(names);
  }
  if (around.length === 0) return alias;
  return new Map([...alias, ...around.flatMap((names) => [...names])]);
}

export function blockNamesAt(
  base: LocalNames | undefined,
  statements: readonly ts.Statement[],
): LocalNames | undefined {
  const at = statements[0]?.parent;
  if (base === undefined || at === undefined) return undefined;
  const block = ts.isCaseClause(at) || ts.isDefaultClause(at) ? at.parent : at;
  return BLOCK_NAMES.get(base)?.get(block);
}

export function withOuterNames(own: LocalNames | undefined, outer: LocalNames): LocalNames {
  const merged = new Map([...outer, ...(own ?? [])]);
  const blocks = own === undefined ? undefined : BLOCK_NAMES.get(own);
  if (blocks !== undefined) BLOCK_NAMES.set(merged, blocks);
  return merged;
}
