// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { ts } from '../api/index.js';
import type { Expr } from '../../../core/ir/nodes.js';
import { isUnion } from './registry.js';
import { skip } from './condition.js';
import { writesKey } from './writes.js';

const ASSIGNED_TAGS = new WeakMap<ts.Node, number>();

export function noteAssignedTag(site: ts.Node, init: Expr): void {
  if (!isUnion(init.type) || init.op !== 'construct') return;
  const tag = init.args[0];
  if (tag?.op === 'lit' && typeof tag.value === 'number') ASSIGNED_TAGS.set(site, tag.value);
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
    const nearest = lastIndexWhere(
      before,
      (st) => declaredIn([st], name) !== undefined || writesKey([st], name),
    );
    if (nearest < 0) {
      if (declaredIn(list, name) !== undefined) return undefined;
      continue;
    }
    const stopper = before[nearest]!;
    const decl = declaredIn([stopper], name);
    const site = decl ?? simpleAssignmentTo(stopper, name);
    const tag = site === undefined ? undefined : ASSIGNED_TAGS.get(site);
    if (tag === undefined) return undefined;
    return writesKey([within, ...regions], name) ? undefined : 1 << tag;
  }
  return undefined;
}

function lastIndexWhere<T>(items: readonly T[], test: (item: T) => boolean): number {
  for (let i = items.length - 1; i >= 0; i--) if (test(items[i]!)) return i;
  return -1;
}

export function simpleAssignmentTo(
  stmt: ts.Statement,
  name: string,
): ts.BinaryExpression | undefined {
  if (!ts.isExpressionStatement(stmt)) return undefined;
  const e = skip(stmt.expression);
  return ts.isBinaryExpression(e) &&
    e.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    ts.isIdentifier(skip(e.left)) &&
    (skip(e.left) as ts.Identifier).text === name
    ? e
    : undefined;
}
