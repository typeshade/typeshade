// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { ts } from '../api/index.js';
import {
  conditionFacts,
  labelMask,
  pathKey,
  skip,
  switchScrutinee,
  type Reading,
} from './condition.js';
import { fullMask } from './classes.js';
import { assignedMaskAt } from './assigned.js';
import { writesKey } from './writes.js';

export function terminates(s: ts.Statement | undefined): boolean {
  if (s === undefined) return false;
  if (
    ts.isReturnStatement(s) ||
    ts.isThrowStatement(s) ||
    ts.isBreakStatement(s) ||
    ts.isContinueStatement(s)
  )
    return true;
  if (ts.isBlock(s)) return s.statements.some((x) => terminates(x));
  if (ts.isIfStatement(s))
    return (
      s.elseStatement !== undefined && terminates(s.thenStatement) && terminates(s.elseStatement)
    );
  return false;
}

function clauseMask(
  clause: ts.CaseClause | ts.DefaultClause,
  key: string,
  reading: Reading,
): { readonly mask: number; readonly regions: readonly ts.Node[] } | undefined {
  const switched = clause.parent.parent;
  const scrutinee = switchScrutinee(switched.expression);
  if (scrutinee === undefined || pathKey(scrutinee.operand) !== key) return undefined;
  const all = fullMask(reading.count);
  const clauses = switched.caseBlock.clauses;
  const labelled = (c: ts.CaseOrDefaultClause): number => {
    if (ts.isDefaultClause(c)) return all;
    const label = skip(c.expression);
    return ts.isStringLiteralLike(label) ? labelMask(scrutinee, label.text, reading) : all;
  };
  const own = (c: ts.CaseOrDefaultClause): number =>
    ts.isDefaultClause(c)
      ? clauses.reduce((rest, o) => (ts.isCaseClause(o) ? rest & ~labelled(o) : rest), all)
      : labelled(c);
  let at = clauses.indexOf(clause);
  let mask = own(clause);
  const regions: ts.Node[] = [clause];
  while (at > 0 && !clauses[at - 1]!.statements.some((s) => terminates(s))) {
    at -= 1;
    mask |= own(clauses[at]!);
    regions.push(clauses[at]!);
  }
  return { mask, regions };
}

export function tagMaskAt(node: ts.Expression, key: string, reading: Reading): number {
  const root = key.split('.')[0]!;
  let mask = fullMask(reading.count);
  if (key === root) mask &= assignedMaskAt(node, root) ?? mask;
  const guard = (cond: ts.Expression, side: 't' | 'f', regions: readonly ts.Node[]): void => {
    const facts = conditionFacts(cond, key, reading);
    if (facts !== undefined && !writesKey(regions, key)) mask &= facts[side];
  };
  let child: ts.Node = node;
  for (let at: ts.Node | undefined = node.parent; at !== undefined; child = at, at = at.parent) {
    if (ts.isFunctionLike(at)) break;
    if (ts.isCaseClause(at) || ts.isDefaultClause(at)) {
      const held = clauseMask(at, key, reading);
      if (held !== undefined && !writesKey(held.regions, key)) mask &= held.mask;
    }
    if (ts.isIfStatement(at)) {
      if (child === at.thenStatement) guard(at.expression, 't', [at.thenStatement]);
      else if (child === at.elseStatement) guard(at.expression, 'f', [at.elseStatement]);
    } else if (ts.isConditionalExpression(at)) {
      if (child === at.whenTrue) guard(at.condition, 't', [at.whenTrue]);
      else if (child === at.whenFalse) guard(at.condition, 'f', [at.whenFalse]);
    } else if (ts.isBinaryExpression(at) && child === at.right) {
      const op = at.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken) guard(at.left, 't', [at.right]);
      else if (op === ts.SyntaxKind.BarBarToken) guard(at.left, 'f', [at.right]);
    } else if (
      ts.isBlock(at) ||
      ts.isSourceFile(at) ||
      ts.isCaseClause(at) ||
      ts.isDefaultClause(at)
    ) {
      const list = at.statements;
      for (const s of list.slice(0, list.indexOf(child as ts.Statement))) {
        if (!ts.isIfStatement(s)) continue;
        const region = list.slice(list.indexOf(s) + 1);
        if (terminates(s.thenStatement) && !terminates(s.elseStatement))
          guard(s.expression, 'f', region);
        else if (terminates(s.elseStatement) && !terminates(s.thenStatement))
          guard(s.expression, 't', region);
      }
    }
  }
  return mask;
}

export const singleTag = (mask: number): number | undefined =>
  mask !== 0 && (mask & (mask - 1)) === 0 ? Math.log2(mask) : undefined;

export { pathKey };
