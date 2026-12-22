import type ts from 'typescript';
import type { FuncDecl } from '../../core/ir/nodes.js';

let copyTag: string | undefined;
const copyKeys = new WeakMap<ts.Node, Map<string, object>>();

export function keyOf(decl: ts.Node): object {
  if (copyTag === undefined) return decl;
  let byTag = copyKeys.get(decl);
  if (byTag === undefined) copyKeys.set(decl, (byTag = new Map()));
  let key = byTag.get(copyTag);
  if (key === undefined) byTag.set(copyTag, (key = { decl, copy: copyTag }));
  return key;
}

export function inCopy<T>(tag: string | undefined, run: () => T): T {
  const outer = copyTag;
  copyTag = tag;
  try {
    return run();
  } finally {
    copyTag = outer;
  }
}

const homeTags = new WeakMap<FuncDecl, string>();

export function setHomeTag(stub: FuncDecl, tag: string): void {
  homeTags.set(stub, tag);
}

export function homeTagOf(stub: FuncDecl): string | undefined {
  return homeTags.get(stub);
}

export function currentCopy(): string | undefined {
  return copyTag;
}

const calleeKeys = new WeakMap<ts.Node, Map<string, object>>();

export function calleeKeyOf(node: ts.Node, instance = ''): object {
  let byInstance = calleeKeys.get(node);
  if (byInstance === undefined) calleeKeys.set(node, (byInstance = new Map()));
  let key = byInstance.get(instance);
  if (key === undefined) byInstance.set(instance, (key = { node, instance }));
  return key;
}
