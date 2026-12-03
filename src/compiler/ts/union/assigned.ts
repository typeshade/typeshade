// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import { isUnion } from './registry.js';
import { writesKey } from './writes.js';

const ASSIGNED_TAGS = new WeakMap<ts.Node, number>();

export function noteAssignedTag(decl: ts.VariableDeclaration, init: Expr): void {
  if (!isUnion(init.type) || init.op !== 'construct') return;
  const tag = init.args[0];
  if (tag?.op === 'lit' && typeof tag.value === 'number') ASSIGNED_TAGS.set(decl, tag.value);
}

const isLoop = (n: ts.Node): boolean =>
  ts.isForStatement(n) || ts.isWhileStatement(n) || ts.isDoStatement(n) || ts.isForOfStatement(n);

function declaredIn(
  list: readonly ts.Statement[],
  name: string,
): ts.VariableDeclaration | undefined {
  for (const s of list) {
    if (!ts.isVariableStatement(s)) continue;
    for (const d of s.declarationList.declarations)
      if (ts.isIdentifier(d.name) && d.name.text === name) return d;
  }
  return undefined;
}

export function assignedMaskAt(node: ts.Expression, name: string): number | undefined {
  const regions: ts.Node[] = [];
  let child: ts.Node = node;
  let up: ts.Node | undefined = node.parent;
  while (up !== undefined) {
    const at: ts.Node = up;
    up = at.parent;
    const within = child;
    child = at;
    if (ts.isFunctionLike(at)) return undefined;
    if (isLoop(at)) regions.push(at);
    if (!(ts.isBlock(at) || ts.isSourceFile(at) || ts.isCaseClause(at) || ts.isDefaultClause(at)))
      continue;
    const list = at.statements;
    const before = list.slice(0, list.indexOf(within as ts.Statement));
    const decl = declaredIn(before, name);
    if (decl === undefined) {
      if (declaredIn(list, name) !== undefined) return undefined;
      continue;
    }
    const tag = ASSIGNED_TAGS.get(decl);
    if (tag === undefined) return undefined;
    const after = before.slice(before.findIndex((s) => s === decl.parent.parent) + 1);
    return writesKey([...after, within, ...regions], name) ? undefined : 1 << tag;
  }
  return undefined;
}
