import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  ForStatement,
  Identifier,
  Node,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isDoStatement,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionLike,
  isIdentifier,
  isObjectLiteralExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isSourceFile,
  isVariableDeclarationList,
  isWhileStatement,
} from 'typescript/ast/is';
import { skipParenNodes, writtenNumber } from './written-syntax.js';

function namesTargeted(target: Expression): Identifier[] {
  const to = skipParenNodes(target);
  if (isIdentifier(to)) return [to];
  if (!isArrayLiteralExpression(to) && !isObjectLiteralExpression(to)) return [];
  const names: Identifier[] = [];
  const visit = (n: Node): void => {
    if (isIdentifier(n)) names.push(n);
    n.forEachChild(visit);
  };
  visit(to);
  return names;
}

export function storesTo(
  name: string,
  body: Node,
  refersToIt: (id: Identifier) => boolean = () => true,
): boolean {
  let found = false;
  const visit = (n: Node): void => {
    if (found) return;
    const target =
      isBinaryExpression(n) &&
      n.operatorToken.kind >= SyntaxKind.FirstAssignment &&
      n.operatorToken.kind <= SyntaxKind.LastAssignment
        ? n.left
        : (isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) &&
            (n.operator === SyntaxKind.PlusPlusToken || n.operator === SyntaxKind.MinusMinusToken)
          ? n.operand
          : undefined;
    if (target !== undefined)
      found = namesTargeted(target as Expression).some((id) => id.text === name && refersToIt(id));
    n.forEachChild(visit);
  };
  visit(body);
  return found;
}

function stepsByOne(name: string, step: Expression | undefined): boolean {
  if (step === undefined) return false;
  const n = skipParenNodes(step);
  if (
    (isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) &&
    n.operator === SyntaxKind.PlusPlusToken
  ) {
    return isIdentifier(n.operand) && n.operand.text === name;
  }
  return (
    isBinaryExpression(n) &&
    n.operatorToken.kind === SyntaxKind.PlusEqualsToken &&
    isIdentifier(n.left) &&
    n.left.text === name &&
    writtenNumber(n.right) === 1
  );
}

export function constantTripCount(loop: ForStatement): number | undefined {
  const init = loop.initializer;
  if (init === undefined || !isVariableDeclarationList(init)) return undefined;
  if (init.declarations.length !== 1) return undefined;
  const counter = init.declarations[0]!;
  if (!isIdentifier(counter.name) || counter.initializer === undefined) return undefined;
  const name = counter.name.text;
  const start = writtenNumber(counter.initializer);
  const condition = loop.condition === undefined ? undefined : skipParenNodes(loop.condition);
  if (start === undefined || condition === undefined || !isBinaryExpression(condition)) {
    return undefined;
  }
  const k = condition.operatorToken.kind;
  const inclusive = k === SyntaxKind.LessThanEqualsToken;
  if (k !== SyntaxKind.LessThanToken && !inclusive) return undefined;
  const left = skipParenNodes(condition.left);
  const end = writtenNumber(condition.right);
  if (!isIdentifier(left) || left.text !== name || end === undefined) return undefined;
  if (!stepsByOne(name, loop.incrementor) || storesTo(name, loop.statement)) return undefined;
  const count = Math.ceil(end - start) + (inclusive && Number.isInteger(end - start) ? 1 : 0);
  return Math.max(0, count);
}

export function storeExecutions(store: Node, declaration: Node): number {
  let container: Node | undefined = declaration.parent;
  while (container !== undefined && !isFunctionLike(container) && !isSourceFile(container)) {
    container = container.parent;
  }
  let times = 1;
  for (let n: Node | undefined = store.parent; n !== undefined; n = n.parent) {
    if (n === container) return times;
    if (isFunctionLike(n) || isSourceFile(n)) return Infinity;
    if (isForStatement(n)) {
      const inBody = store.pos >= n.statement.pos && store.end <= n.statement.end;
      const inInitializer =
        n.initializer !== undefined &&
        store.pos >= n.initializer.pos &&
        store.end <= n.initializer.end;
      if (inInitializer) continue;
      const count = inBody ? constantTripCount(n) : undefined;
      if (count === undefined) return Infinity;
      times *= count;
    } else if (
      isWhileStatement(n) ||
      isDoStatement(n) ||
      isForOfStatement(n) ||
      isForInStatement(n)
    ) {
      return Infinity;
    }
  }
  return Infinity;
}

type StoreAt =
  | { readonly kind: 'compound'; readonly id: Identifier }
  | { readonly kind: 'value' | 'opaque'; readonly expr?: Expression };

export function groupExecutions(
  group: readonly VariableDeclaration[],
  storesOf: (v: VariableDeclaration) => readonly StoreAt[],
): number {
  let executions = 0;
  for (const v of group) {
    for (const s of storesOf(v)) {
      const at = s.kind === 'compound' ? s.id : s.expr;
      executions += s.kind === 'opaque' || at === undefined ? 1 : storeExecutions(at, v);
    }
  }
  return executions;
}
