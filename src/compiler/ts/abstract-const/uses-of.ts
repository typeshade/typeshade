import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  ForStatement,
  Identifier,
  Node,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isBlock,
  isCaseBlock,
  isForStatement,
  isFunctionDeclaration,
  isIdentifier,
  isIterationStatement,
  isMethodDeclaration,
  isNumericLiteral,
  isParameterDeclaration,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isSourceFile,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { isCodeSignature } from '../syntax/code-signature.js';
import { declarationOf } from './declaration-of.js';
import { type Held, storeOf } from './known-value/stores.js';
import { identifiersNamed, skipParenUp } from './syntax-lookup.js';

const isName = (id: Identifier): boolean => {
  const p = id.parent;
  return (
    (isPropertyAccessExpression(p) && p.name === id) ||
    ((isPropertyAssignment(p) ||
      isVariableDeclaration(p) ||
      isParameterDeclaration(p) ||
      isPropertyDeclaration(p) ||
      isPropertySignatureDeclaration(p) ||
      isMethodDeclaration(p) ||
      isFunctionDeclaration(p)) &&
      p.name === id)
  );
};

function scopeOf(d: Node): Node {
  let n = d.parent;
  while (
    !isBlock(n) &&
    !isSourceFile(n) &&
    !isCaseBlock(n) &&
    !isIterationStatement(n, false) &&
    !isCodeSignature(n)
  ) {
    n = n.parent;
  }
  return n;
}

const inside = (n: Node, scope: Node): boolean => n.pos >= scope.pos && n.end <= scope.end;

export function usesOf(d: Held): readonly Identifier[] {
  if (!isIdentifier(d.name)) return [];
  const name = d.name.text;
  const scope = scopeOf(d);
  return identifiersNamed(d.getSourceFile(), name).filter((id) => {
    if (id === d.name || isName(id) || !inside(id, scope)) return false;
    const found = declarationOf(name, id);
    return found === d || found === undefined || !inside(found, scope);
  });
}

const stores = (id: Identifier): boolean => storeOf(id) !== undefined;

export const storedAgain = (d: Held): boolean => usesOf(d).some(stores);

export type Stores = 'none' | 'replaced' | 'stepped' | 'other';

const DEPTH = 8;

const STEP_LIMIT = 256;

const BOUND_LIMIT = 32768;

const RISES_TO = new Map<SyntaxKind, boolean>([
  [SyntaxKind.LessThanToken, true],
  [SyntaxKind.LessThanEqualsToken, true],
  [SyntaxKind.GreaterThanToken, false],
  [SyntaxKind.GreaterThanEqualsToken, false],
]);

function rises(id: Identifier): boolean {
  const p = skipParenUp(id).parent;
  const kind = isBinaryExpression(p)
    ? p.operatorToken.kind
    : isPrefixUnaryExpression(p) || isPostfixUnaryExpression(p)
      ? p.operator
      : undefined;
  const value = replacedBy(id);
  return (
    kind === SyntaxKind.PlusPlusToken ||
    kind === SyntaxKind.PlusEqualsToken ||
    (value !== undefined &&
      isBinaryExpression(value) &&
      value.operatorToken.kind === SyntaxKind.PlusToken)
  );
}

const isBound = (e: Expression): boolean =>
  isPrefixUnaryExpression(e)
    ? e.operator === SyntaxKind.MinusToken && isBound(e.operand)
    : isNumericLiteral(e) && Number(e.text) <= BOUND_LIMIT;

function countsTo(loop: ForStatement, id: Identifier): boolean {
  const { condition, incrementor } = loop;
  if (incrementor === undefined || !inside(id, incrementor)) return false;
  if (condition === undefined || !isBinaryExpression(condition)) return false;
  const below = RISES_TO.get(condition.operatorToken.kind);
  if (below === undefined) return false;
  const reads = (e: Expression): boolean => isIdentifier(e) && e.text === id.text;
  const { left, right } = condition;
  if (reads(left)) return isBound(right) && below === rises(id);
  return reads(right) && isBound(left) && below !== rises(id);
}

function repeatsBounded(id: Identifier, scope: Node): boolean {
  for (let n: Node = id; ; n = n.parent) {
    if (isIterationStatement(n, false)) return isForStatement(n) && countsTo(n, id);
    if (n === scope) return true;
    if (isCodeSignature(n)) return false;
  }
}

const isStep = (e: Expression): boolean =>
  isNumericLiteral(e) && Number.isInteger(Number(e.text)) && Number(e.text) <= STEP_LIMIT;

export const replacedBy = (id: Identifier): Expression | undefined => {
  const target = skipParenUp(id);
  const p = target.parent;
  return isBinaryExpression(p) &&
    p.left === target &&
    p.operatorToken.kind === SyntaxKind.EqualsToken
    ? p.right
    : undefined;
};

const stepsItself = (value: Expression, name: string): boolean =>
  isBinaryExpression(value) &&
  (value.operatorToken.kind === SyntaxKind.PlusToken ||
    value.operatorToken.kind === SyntaxKind.MinusToken) &&
  isIdentifier(value.left) &&
  value.left.text === name &&
  isStep(value.right);

function comesFrom(value: Node, uses: readonly Identifier[], depth = 0): boolean {
  if (depth > DEPTH || uses.some((use) => inside(use, value))) return true;
  const readsOne = (n: Node): boolean => {
    const held = isIdentifier(n) ? declarationOf(n.text, n) : undefined;
    if (held !== undefined && isVariableDeclaration(held) && held.initializer !== undefined) {
      if (!inside(n, held) && comesFrom(held.initializer, uses, depth + 1)) return true;
    }
    return n.forEachChild((c) => readsOne(c) || undefined) === true;
  };
  return readsOne(value);
}

function storeKind(id: Identifier, uses: readonly Identifier[]): Stores {
  if (!stores(id)) return 'none';
  const value = replacedBy(id);
  if (value !== undefined) {
    if (!comesFrom(value, uses)) return 'replaced';
    return stepsItself(value, id.text) ? 'stepped' : 'other';
  }
  const p = skipParenUp(id).parent;
  if (!isBinaryExpression(p)) return storeOf(id)?.operator === undefined ? 'other' : 'stepped';
  const op = p.operatorToken.kind;
  return (op === SyntaxKind.PlusEqualsToken || op === SyntaxKind.MinusEqualsToken) &&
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

export function heldIn(value: Node): VariableDeclaration | undefined {
  const use = skipParenUp(value);
  const p = use.parent;
  if (isVariableDeclaration(p)) {
    return p.initializer === use && isIdentifier(p.name) ? p : undefined;
  }
  if (!isBinaryExpression(p) || p.right !== use) return undefined;
  if (p.operatorToken.kind !== SyntaxKind.EqualsToken) return undefined;
  let target = p.left;
  while (isParenthesizedExpression(target)) target = target.expression;
  const d = isIdentifier(target) ? declarationOf(target.text, target) : undefined;
  return d !== undefined && isVariableDeclaration(d) && isIdentifier(d.name) ? d : undefined;
}
