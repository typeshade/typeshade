// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type {
  BinaryExpression,
  Expression,
  Node,
  Statement,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isBlock,
  isCaseClause,
  isDefaultClause,
  isExpressionStatement,
  isFunctionLike,
  isIdentifier,
  isSourceFile,
  isVariableStatement,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import { isUnion } from './registry.js';
import type { Changes } from './changes.js';
import { pathKey, skip } from './condition.js';
import { isLoop, type ReadAt } from './read-order.js';
import { writesKey } from './writes.js';
import { nodeRunTable } from '../source-file/run-state.js';

const ASSIGNED_TAGS = nodeRunTable<Node, number | undefined>();

function writtenTagOf(value: Expr): number | undefined {
  const tag = isUnion(value.type) && value.op === 'construct' ? value.args[0] : undefined;
  return tag?.op === 'lit' && typeof tag.value === 'number' ? tag.value : undefined;
}

export function noteAssignedTag(site: Node, value: Expr): void {
  ASSIGNED_TAGS.set(site, writtenTagOf(value));
}

function declaredIn(list: readonly Statement[], name: string): VariableDeclaration | undefined {
  for (const s of list) {
    if (!isVariableStatement(s)) continue;
    for (const d of s.declarationList.declarations)
      if (isIdentifier(d.name) && d.name.text === name) return d;
  }
  return undefined;
}

export function assignedMaskAt(
  node: Expression,
  name: string,
  changes: Changes,
  read?: ReadAt,
): number | undefined {
  const writes = (nodes: readonly Node[]): boolean =>
    writesKey(nodes, name, undefined, read) || changes(nodes);
  const regions: Node[] = [];
  let child: Node = node;
  let up: Node | undefined = node.parent;
  while (up !== undefined) {
    const at: Node = up;
    up = at.parent;
    const within = child;
    child = at;
    if (isFunctionLike(at)) return undefined;
    if (isLoop(at)) regions.push(at);
    if (!(isBlock(at) || isSourceFile(at) || isCaseClause(at) || isDefaultClause(at))) continue;
    const list = at.statements;
    const before = list.slice(0, list.indexOf(within as Statement));
    const nearest = lastIndexWhere(
      before,
      (st) => declaredIn([st], name) !== undefined || writes([st]),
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
    return writes([within, ...regions]) ? undefined : 1 << tag;
  }
  return undefined;
}

export function maskAfter(arm: Statement, key: string, changes: Changes): number | undefined {
  const list = isBlock(arm) ? arm.statements : [arm];
  if (declaredIn(list, key.split('.')[0]!) !== undefined) return undefined;
  const last = list[lastIndexWhere(list, (st) => changes([st]))];
  const site = last === undefined ? undefined : simpleAssignmentTo(last, key);
  const tag = site === undefined ? undefined : ASSIGNED_TAGS.get(site);
  return tag === undefined ? undefined : 1 << tag;
}

function lastIndexWhere<T>(items: readonly T[], test: (item: T) => boolean): number {
  for (let i = items.length - 1; i >= 0; i--) if (test(items[i]!)) return i;
  return -1;
}

export function simpleAssignmentTo(stmt: Statement, key: string): BinaryExpression | undefined {
  if (!isExpressionStatement(stmt)) return undefined;
  const e = skip(stmt.expression);
  return isBinaryExpression(e) &&
    e.operatorToken.kind === SyntaxKind.EqualsToken &&
    pathKey(e.left) === key
    ? e
    : undefined;
}
