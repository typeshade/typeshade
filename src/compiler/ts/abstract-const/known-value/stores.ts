import ts from 'typescript';
import { identifiersNamed } from '../syntax-lookup.js';

export type Held = ts.VariableDeclaration | ts.ParameterDeclaration;

export interface Store {
  readonly at: ts.Node;
  readonly target: ts.Expression;
  readonly operator?: ts.SyntaxKind;
  readonly value?: ts.Expression;
}

export interface Uses {
  readonly names: readonly ts.Identifier[];
  readonly stores: readonly Store[];
  readonly shared: boolean;
}

const isAssignment = (k: ts.SyntaxKind): boolean =>
  k >= ts.SyntaxKind.FirstAssignment && k <= ts.SyntaxKind.LastAssignment;

function accessTop(id: ts.Identifier): ts.Expression {
  let n: ts.Expression = id;
  for (let p = n.parent; ; p = n.parent) {
    const reaches =
      ts.isParenthesizedExpression(p) ||
      ts.isNonNullExpression(p) ||
      ((ts.isPropertyAccessExpression(p) || ts.isElementAccessExpression(p)) && p.expression === n);
    if (!reaches) return n;
    n = p as ts.Expression;
  }
}

function patternTarget(n: ts.Node): boolean {
  let at: ts.Node = n;
  for (let p = at.parent; p !== undefined; at = p, p = at.parent) {
    if ((ts.isForOfStatement(p) || ts.isForInStatement(p)) && p.initializer === at) return true;
    if (ts.isBinaryExpression(p) && p.left === at) {
      return p.operatorToken.kind === ts.SyntaxKind.EqualsToken;
    }
    const passes =
      ts.isParenthesizedExpression(p) ||
      ts.isSpreadElement(p) ||
      ts.isSpreadAssignment(p) ||
      ts.isArrayLiteralExpression(p) ||
      ts.isObjectLiteralExpression(p) ||
      ts.isShorthandPropertyAssignment(p) ||
      (ts.isPropertyAssignment(p) && p.initializer === at);
    if (!passes) return false;
  }
  return false;
}

function storeAt(target: ts.Expression): Store | undefined {
  const p = target.parent;
  if (ts.isBinaryExpression(p) && p.left === target && isAssignment(p.operatorToken.kind)) {
    return { at: p, target, operator: p.operatorToken.kind, value: p.right };
  }
  if (
    (ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p)) &&
    (p.operator === ts.SyntaxKind.PlusPlusToken || p.operator === ts.SyntaxKind.MinusMinusToken)
  ) {
    return { at: p, target, operator: p.operator };
  }
  return patternTarget(target) ? { at: target, target } : undefined;
}

const readsElement = (id: ts.Identifier): boolean => {
  let n: ts.Node = id;
  while (ts.isParenthesizedExpression(n.parent) || ts.isNonNullExpression(n.parent)) n = n.parent;
  const p = n.parent;
  return (
    (ts.isElementAccessExpression(p) && p.expression === n) ||
    (ts.isPropertyAccessExpression(p) && p.expression === n && p.name.text === 'length')
  );
};

export function usesOf(
  d: Held,
  declarationOf: (name: string, at: ts.Node) => ts.Node | undefined,
): Uses {
  const name = (d.name as ts.Identifier).text;
  const ids = identifiersNamed(d.getSourceFile(), name).filter(
    (id) => id !== d.name && declarationOf(name, id) === d,
  );
  const stores = ids.flatMap((id) => storeAt(accessTop(id)) ?? []);
  return { names: ids, stores, shared: ids.some((id) => !readsElement(id)) };
}
