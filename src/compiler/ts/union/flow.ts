// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type {
  Block,
  CaseBlock,
  CaseClause,
  CaseOrDefaultClause,
  DefaultClause,
  Expression,
  Node,
  SourceFile,
  Statement,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isBlock,
  isBreakStatement,
  isCaseClause,
  isConditionalExpression,
  isContinueStatement,
  isDefaultClause,
  isForOfStatement,
  isForStatement,
  isFunctionLike,
  isIfStatement,
  isReturnStatement,
  isSourceFile,
  isStringLiteralLikeNode,
  isSwitchStatement,
  isThrowStatement,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { conditionFacts, labelsHeld, pathKey, skip, switchScrutinee } from './condition.js';
import { boundNames } from '../patterns/bound-names.js';
import { fullMask, NO_TAG, type TagSet } from './classes.js';
import { readAt } from './read-order.js';
import { assignedMaskAt, maskAfter } from './assigned.js';
import type { Changes } from './changes.js';
import type { Reading } from './held.js';
import { writesKey } from './writes.js';

export function terminates(s: Statement | undefined): boolean {
  if (s === undefined) return false;
  if (isReturnStatement(s) || isThrowStatement(s) || isBreakStatement(s) || isContinueStatement(s))
    return true;
  if (isBlock(s)) return s.statements.some((x) => terminates(x));
  if (isIfStatement(s))
    return (
      s.elseStatement !== undefined && terminates(s.thenStatement) && terminates(s.elseStatement)
    );
  return false;
}

function clauseMask(
  clause: CaseClause | DefaultClause,
  key: string,
  reading: Reading,
): { readonly mask: TagSet; readonly regions: readonly Node[] } | undefined {
  const switched = clause.parent.parent;
  if (!isSwitchStatement(switched)) return undefined;
  const scrutinee = switchScrutinee(switched.expression);
  if (scrutinee === undefined || pathKey(scrutinee.operand) !== key) return undefined;
  const all = fullMask(reading.count);
  const clauses = switched.caseBlock.clauses;
  const textOf = (c: CaseOrDefaultClause): string[] => {
    const label = isCaseClause(c) ? skip(c.expression) : undefined;
    return label !== undefined && isStringLiteralLikeNode(label) ? [label.text] : [];
  };
  const own = (c: CaseOrDefaultClause): TagSet => {
    if (isDefaultClause(c))
      return all & ~labelsHeld(scrutinee, clauses.flatMap(textOf), reading).sure;
    const label = textOf(c);
    return label.length === 0 ? all : labelsHeld(scrutinee, label, reading).may;
  };
  let at = clauses.indexOf(clause);
  let mask = own(clause);
  const regions: Node[] = [clause];
  while (at > 0 && !clauses[at - 1]!.statements.some((s) => terminates(s))) {
    at -= 1;
    mask |= own(clauses[at]!);
    regions.push(clauses[at]!);
  }
  return { mask, regions };
}

const statementsOfScope = (at: Block | SourceFile | CaseOrDefaultClause): readonly Statement[] =>
  isCaseClause(at) || isDefaultClause(at)
    ? (at.parent as CaseBlock).clauses.flatMap((c) => [...c.statements])
    : at.statements;

function declaresIn(at: Node, name: string): boolean {
  const lists =
    isBlock(at) || isSourceFile(at) || isCaseClause(at) || isDefaultClause(at)
      ? statementsOfScope(at)
          .filter(isVariableStatement)
          .map((s) => s.declarationList)
      : (isForStatement(at) || isForOfStatement(at)) &&
          at.initializer !== undefined &&
          isVariableDeclarationList(at.initializer)
        ? [at.initializer]
        : [];
  return lists.some((l) => l.declarations.some((d) => boundNames(d.name).includes(name)));
}

export function tagMaskAt(
  node: Expression,
  key: string,
  reading: Reading,
  changes: Changes,
): TagSet {
  const root = key.split('.')[0]!;
  let mask = fullMask(reading.count);
  const narrow = (to: TagSet | undefined): void => {
    if (to !== undefined && (mask & to) !== NO_TAG) mask &= to;
  };
  const read = readAt(node, reading.members);
  const changed: Changes = (regions) => changes(regions, read);
  const writes = (regions: readonly Node[]): boolean =>
    writesKey(regions, key, undefined, read) || changed(regions);
  const guard = (
    cond: Expression,
    side: 't' | 'f',
    regions: readonly Node[],
    otherArm?: Statement,
  ): void => {
    const facts = conditionFacts(cond, key, reading, changes);
    if (facts === undefined || writes(regions)) return;
    if (otherArm === undefined || !changed([otherArm])) narrow(facts[side]);
    else narrow(maskAfter(otherArm, key, changed));
  };
  let child: Node = node;
  for (let at: Node | undefined = node.parent; at !== undefined; child = at, at = at.parent) {
    if (isFunctionLike(at)) break;
    if ((isCaseClause(at) || isDefaultClause(at)) && !declaresIn(at, root)) {
      const held = clauseMask(at, key, reading);
      if (held !== undefined && !writes(held.regions)) narrow(held.mask);
    }
    if (isIfStatement(at)) {
      if (child === at.thenStatement) guard(at.expression, 't', [at.thenStatement]);
      else if (child === at.elseStatement) guard(at.expression, 'f', [at.elseStatement]);
    } else if (isConditionalExpression(at)) {
      if (child === at.whenTrue) guard(at.condition, 't', [at.whenTrue]);
      else if (child === at.whenFalse) guard(at.condition, 'f', [at.whenFalse]);
    } else if (isBinaryExpression(at) && child === at.right) {
      const op = at.operatorToken.kind;
      if (op === SyntaxKind.AmpersandAmpersandToken) guard(at.left, 't', [at.right]);
      else if (op === SyntaxKind.BarBarToken) guard(at.left, 'f', [at.right]);
    } else if (isBlock(at) || isSourceFile(at) || isCaseClause(at) || isDefaultClause(at)) {
      const list = at.statements;
      for (const s of list.slice(0, list.indexOf(child as Statement))) {
        if (!isIfStatement(s)) continue;
        const region = list.slice(list.indexOf(s) + 1);
        if (terminates(s.thenStatement) && !terminates(s.elseStatement))
          guard(s.expression, 'f', region, s.elseStatement);
        else if (terminates(s.elseStatement) && !terminates(s.thenStatement))
          guard(s.expression, 't', region, s.thenStatement);
      }
    }
    if (declaresIn(at, root)) break;
  }
  if (key === root) narrow(assignedMaskAt(node, root, changed, read));
  return mask;
}

export const singleTag = (mask: TagSet): number | undefined =>
  mask !== NO_TAG && (mask & (mask - 1n)) === NO_TAG ? mask.toString(2).length - 1 : undefined;

export { pathKey };
