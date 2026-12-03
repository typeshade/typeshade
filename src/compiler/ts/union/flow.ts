// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import { conditionFacts, pathKey, skip, type Reading } from './condition.js';
import { fullMask } from './classes.js';

function writesRoot(regions: readonly ts.Node[], root: string): boolean {
  let found = false;
  const target = (e: ts.Expression): void => {
    let x = skip(e);
    while (ts.isPropertyAccessExpression(x) || ts.isElementAccessExpression(x))
      x = skip(x.expression);
    if (ts.isIdentifier(x) && x.text === root) found = true;
  };
  const visit = (n: ts.Node): void => {
    if (found) return;
    if (
      ts.isBinaryExpression(n) &&
      n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      n.operatorToken.kind <= ts.SyntaxKind.LastAssignment
    )
      target(n.left);
    if (
      (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) &&
      (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken)
    )
      target(n.operand);
    ts.forEachChild(n, visit);
  };
  for (const r of regions) visit(r);
  return found;
}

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

export function tagMaskAt(node: ts.Expression, key: string, reading: Reading): number {
  const root = key.split('.')[0]!;
  let mask = fullMask(reading.members.length);
  const guard = (cond: ts.Expression, side: 't' | 'f', regions: readonly ts.Node[]): void => {
    const facts = conditionFacts(cond, key, reading);
    if (facts !== undefined && !writesRoot(regions, root)) mask &= facts[side];
  };
  let child: ts.Node = node;
  for (let at: ts.Node | undefined = node.parent; at !== undefined; child = at, at = at.parent) {
    if (ts.isFunctionLike(at)) break;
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
