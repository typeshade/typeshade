import type { Node, Statement } from 'typescript/ast';
import {
  isBlock,
  isCaseBlock,
  isCaseClause,
  isDefaultClause,
  isFunctionLike,
  isModuleBlock,
  isSourceFile,
} from 'typescript/ast/is';
import type { LocalFunction } from './model.js';

export interface NamedLocal extends Pick<LocalFunction, 'decl' | 'localName'> {
  readonly stub: { readonly name: string };
}

type LocalNames = ReadonlyMap<string, string>;

const BLOCK_NAMES = new WeakMap<LocalNames, Map<Node, Map<string, string>>>();

function blockOf(decl: Node): Node | undefined {
  for (let at = decl.parent; at !== undefined; at = at.parent) {
    if (isFunctionLike(at) || isSourceFile(at) || isModuleBlock(at)) return undefined;
    if (isCaseBlock(at)) return at;
    if (isBlock(at)) return isFunctionLike(at.parent) ? undefined : at;
  }
  return undefined;
}

export function bindLocal(alias: Map<string, string>, fn: NamedLocal): void {
  const block = blockOf(fn.decl);
  if (block === undefined) {
    alias.set(fn.localName, fn.stub.name);
    return;
  }
  const blocks = BLOCK_NAMES.get(alias) ?? new Map<Node, Map<string, string>>();
  BLOCK_NAMES.set(alias, blocks);
  const names = blocks.get(block) ?? new Map<string, string>();
  blocks.set(block, names);
  names.set(fn.localName, fn.stub.name);
}

export function aliasAt(alias: Map<string, string>, decl: Node): Map<string, string> {
  const blocks = BLOCK_NAMES.get(alias);
  if (blocks === undefined) return alias;
  const around: LocalNames[] = [];
  for (let at = decl.parent; at !== undefined && !isFunctionLike(at); at = at.parent) {
    const names = blocks.get(at);
    if (names !== undefined) around.unshift(names);
  }
  if (around.length === 0) return alias;
  return new Map([...alias, ...around.flatMap((names) => [...names])]);
}

export function blockNamesAt(
  base: LocalNames | undefined,
  statements: readonly Statement[],
): LocalNames | undefined {
  const at = statements[0]?.parent;
  if (base === undefined || at === undefined) return undefined;
  const block = isCaseClause(at) || isDefaultClause(at) ? at.parent : at;
  return BLOCK_NAMES.get(base)?.get(block);
}

export function withOuterNames(own: LocalNames | undefined, outer: LocalNames): LocalNames {
  const merged = new Map([...outer, ...(own ?? [])]);
  const blocks = own === undefined ? undefined : BLOCK_NAMES.get(own);
  if (blocks !== undefined) BLOCK_NAMES.set(merged, blocks);
  return merged;
}
