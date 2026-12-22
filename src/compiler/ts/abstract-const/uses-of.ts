import ts from 'typescript';
import { declarationOf } from './declaration-of.js';
import { writtenByPattern } from './i32-minimum.js';
import { identifiersNamed, skipParenUp } from './syntax-lookup.js';

type Held = ts.VariableDeclaration | ts.ParameterDeclaration;

const isName = (id: ts.Identifier): boolean => {
  const p = id.parent;
  return (
    (ts.isPropertyAccessExpression(p) && p.name === id) ||
    ((ts.isPropertyAssignment(p) ||
      ts.isVariableDeclaration(p) ||
      ts.isParameter(p) ||
      ts.isPropertyDeclaration(p) ||
      ts.isPropertySignature(p) ||
      ts.isMethodDeclaration(p) ||
      ts.isFunctionDeclaration(p)) &&
      p.name === id)
  );
};

function scopeOf(d: ts.Node): ts.Node {
  let n = d.parent;
  while (
    !ts.isBlock(n) &&
    !ts.isSourceFile(n) &&
    !ts.isCaseBlock(n) &&
    !ts.isIterationStatement(n, false) &&
    !ts.isFunctionLike(n)
  ) {
    n = n.parent;
  }
  return n;
}

const inside = (n: ts.Node, scope: ts.Node): boolean => n.pos >= scope.pos && n.end <= scope.end;

export function usesOf(d: Held): readonly ts.Identifier[] {
  if (!ts.isIdentifier(d.name)) return [];
  const name = d.name.text;
  const scope = scopeOf(d);
  return identifiersNamed(d.getSourceFile(), name).filter((id) => {
    if (id === d.name || isName(id) || !inside(id, scope)) return false;
    const found = declarationOf(name, id);
    return found === d || found === undefined || !inside(found, scope);
  });
}

function stores(id: ts.Identifier): boolean {
  if (writtenByPattern(id)) return true;
  const target = skipParenUp(id);
  const p = target.parent;
  if (ts.isBinaryExpression(p)) {
    const op = p.operatorToken.kind;
    return (
      p.left === target && op >= ts.SyntaxKind.FirstAssignment && op <= ts.SyntaxKind.LastAssignment
    );
  }
  return (
    (ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p)) &&
    (p.operator === ts.SyntaxKind.PlusPlusToken || p.operator === ts.SyntaxKind.MinusMinusToken)
  );
}

export const storedAgain = (d: Held): boolean => usesOf(d).some(stores);

export type Stores = 'none' | 'replaced' | 'stepped' | 'other';

const DEPTH = 8;

const STEP_LIMIT = 256;

const BOUND_LIMIT = 32768;

const RISES_TO = new Map<ts.SyntaxKind, boolean>([
  [ts.SyntaxKind.LessThanToken, true],
  [ts.SyntaxKind.LessThanEqualsToken, true],
  [ts.SyntaxKind.GreaterThanToken, false],
  [ts.SyntaxKind.GreaterThanEqualsToken, false],
]);

function rises(id: ts.Identifier): boolean {
  const p = skipParenUp(id).parent;
  const kind = ts.isBinaryExpression(p)
    ? p.operatorToken.kind
    : ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p)
      ? p.operator
      : undefined;
  const value = replacedBy(id);
  return (
    kind === ts.SyntaxKind.PlusPlusToken ||
    kind === ts.SyntaxKind.PlusEqualsToken ||
    (value !== undefined &&
      ts.isBinaryExpression(value) &&
      value.operatorToken.kind === ts.SyntaxKind.PlusToken)
  );
}

const isBound = (e: ts.Expression): boolean =>
  ts.isPrefixUnaryExpression(e)
    ? e.operator === ts.SyntaxKind.MinusToken && isBound(e.operand)
    : ts.isNumericLiteral(e) && Number(e.text) <= BOUND_LIMIT;

function countsTo(loop: ts.ForStatement, id: ts.Identifier): boolean {
  const { condition, incrementor } = loop;
  if (incrementor === undefined || !inside(id, incrementor)) return false;
  if (condition === undefined || !ts.isBinaryExpression(condition)) return false;
  const below = RISES_TO.get(condition.operatorToken.kind);
  if (below === undefined) return false;
  const reads = (e: ts.Expression): boolean => ts.isIdentifier(e) && e.text === id.text;
  const { left, right } = condition;
  if (reads(left)) return isBound(right) && below === rises(id);
  return reads(right) && isBound(left) && below !== rises(id);
}

function repeatsBounded(id: ts.Identifier, scope: ts.Node): boolean {
  for (let n: ts.Node = id; ; n = n.parent) {
    if (ts.isIterationStatement(n, false)) return ts.isForStatement(n) && countsTo(n, id);
    if (n === scope) return true;
    if (ts.isFunctionLike(n)) return false;
  }
}

const isStep = (e: ts.Expression): boolean =>
  ts.isNumericLiteral(e) && Number.isInteger(Number(e.text)) && Number(e.text) <= STEP_LIMIT;

export const replacedBy = (id: ts.Identifier): ts.Expression | undefined => {
  const target = skipParenUp(id);
  const p = target.parent;
  return ts.isBinaryExpression(p) &&
    p.left === target &&
    p.operatorToken.kind === ts.SyntaxKind.EqualsToken
    ? p.right
    : undefined;
};

const stepsItself = (value: ts.Expression, name: string): boolean =>
  ts.isBinaryExpression(value) &&
  (value.operatorToken.kind === ts.SyntaxKind.PlusToken ||
    value.operatorToken.kind === ts.SyntaxKind.MinusToken) &&
  ts.isIdentifier(value.left) &&
  value.left.text === name &&
  isStep(value.right);

function comesFrom(value: ts.Node, uses: readonly ts.Identifier[], depth = 0): boolean {
  if (depth > DEPTH || uses.some((use) => inside(use, value))) return true;
  const readsOne = (n: ts.Node): boolean => {
    const held = ts.isIdentifier(n) ? declarationOf(n.text, n) : undefined;
    if (held !== undefined && ts.isVariableDeclaration(held) && held.initializer !== undefined) {
      if (!inside(n, held) && comesFrom(held.initializer, uses, depth + 1)) return true;
    }
    return ts.forEachChild(n, (c) => readsOne(c) || undefined) === true;
  };
  return readsOne(value);
}

function storeKind(id: ts.Identifier, uses: readonly ts.Identifier[]): Stores {
  if (!stores(id)) return 'none';
  const value = replacedBy(id);
  if (value !== undefined) {
    if (!comesFrom(value, uses)) return 'replaced';
    return stepsItself(value, id.text) ? 'stepped' : 'other';
  }
  const p = skipParenUp(id).parent;
  if (!ts.isBinaryExpression(p)) return writtenByPattern(id) ? 'other' : 'stepped';
  const op = p.operatorToken.kind;
  return (op === ts.SyntaxKind.PlusEqualsToken || op === ts.SyntaxKind.MinusEqualsToken) &&
    isStep(p.right)
    ? 'stepped'
    : 'other';
}

export function storesOf(d: Held): Stores {
  const uses = usesOf(d);
  const scope = scopeOf(d);
  const kinds = new Set(
    uses.map((id) => {
      const kind = storeKind(id, uses);
      return kind === 'stepped' && !repeatsBounded(id, scope) ? 'other' : kind;
    }),
  );
  return (['other', 'stepped', 'replaced'] as const).find((k) => kinds.has(k)) ?? 'none';
}

export function heldIn(value: ts.Node): ts.VariableDeclaration | undefined {
  const use = skipParenUp(value);
  const p = use.parent;
  if (ts.isVariableDeclaration(p)) {
    return p.initializer === use && ts.isIdentifier(p.name) ? p : undefined;
  }
  if (!ts.isBinaryExpression(p) || p.right !== use) return undefined;
  if (p.operatorToken.kind !== ts.SyntaxKind.EqualsToken) return undefined;
  let target = p.left;
  while (ts.isParenthesizedExpression(target)) target = target.expression;
  const d = ts.isIdentifier(target) ? declarationOf(target.text, target) : undefined;
  return d !== undefined && ts.isVariableDeclaration(d) && ts.isIdentifier(d.name) ? d : undefined;
}
