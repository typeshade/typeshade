import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier, Node, VariableDeclaration } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isModuleBlock,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isSpreadElement,
  isTypeAssertion,
  isVariableDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { namespaceMemberOf } from '../file-function.js';
import { skipParenUp } from './syntax-lookup.js';
import { destructuringSource, skipParenNodes } from './written-syntax.js';

export interface ElementStore {
  readonly root: Identifier;
  readonly expr: Expression;
  readonly exact: boolean;
}

type DeclarationOf = (id: Identifier) => Node | undefined;

const TYPED_AGGREGATE = /^(vec[234]|mat[234](x[234])?|array)[fiuh]?$/;

function typedAggregate(d: Node | undefined): boolean {
  if (d === undefined || !isVariableDeclaration(d) || d.initializer === undefined) return false;
  const init = skipParenNodes(d.initializer);
  return (
    isCallExpression(init) &&
    isIdentifier(init.expression) &&
    TYPED_AGGREGATE.test(init.expression.text)
  );
}

function bare(e: Expression): Expression {
  let n = e;
  while (
    isParenthesizedExpression(n) ||
    isNonNullExpression(n) ||
    isAsExpression(n) ||
    isSatisfiesExpression(n) ||
    isTypeAssertion(n)
  ) {
    n = n.expression;
  }
  return n;
}

function rootOf(n: Expression): Identifier | undefined {
  let root = bare(n);
  while (isElementAccessExpression(root)) root = bare(root.expression);
  return isIdentifier(root) ? root : undefined;
}

function filled(n: Node): ElementStore | undefined {
  if (!isCallExpression(n) || n.arguments.length === 0) return undefined;
  const callee = n.expression;
  if (!isPropertyAccessExpression(callee) || callee.name.text !== 'fill') return undefined;
  const root = rootOf(callee.expression);
  if (root === undefined) return undefined;
  return {
    root,
    expr: n.arguments[0]!,
    exact: bare(callee.expression) === root,
  };
}

function storeAt(n: Node): ElementStore | undefined {
  if (!isElementAccessExpression(n)) return filled(n);
  const root = rootOf(n);
  if (root === undefined) return undefined;
  const up = skipParenUp(n);
  const p = up.parent;
  if (
    isBinaryExpression(p) &&
    p.left === up &&
    p.operatorToken.kind >= SyntaxKind.FirstAssignment &&
    p.operatorToken.kind <= SyntaxKind.LastAssignment
  ) {
    const exact = p.operatorToken.kind === SyntaxKind.EqualsToken && bare(n.expression) === root;
    return { root, expr: p.right, exact };
  }
  const pattern = destructuringSource(up);
  return pattern === undefined ? undefined : { root, expr: pattern, exact: false };
}

export function elementStore(n: Node, declarationOf: DeclarationOf): ElementStore | undefined {
  const store = storeAt(n);
  return store === undefined || typedAggregate(declarationOf(store.root)) ? undefined : store;
}

interface Stored {
  readonly d: Node;
  readonly exprs: readonly Expression[];
}

function sharedNames(e: Expression, declarationOf: DeclarationOf, out: Set<Node>): void {
  const n = bare(e);
  if (isIdentifier(n)) {
    const found = declarationOf(n);
    if (found !== undefined) out.add(found);
  } else if (isPropertyAccessExpression(n)) {
    const found = namespaceMemberOf(n);
    if (found !== undefined) out.add(found);
  } else if (isConditionalExpression(n)) {
    sharedNames(n.whenTrue, declarationOf, out);
    sharedNames(n.whenFalse, declarationOf, out);
  } else if (isCallExpression(n)) {
    for (const a of n.arguments) sharedNames(a, declarationOf, out);
  }
}

export type Sharers = (root: Node | undefined) => ReadonlySet<Node>;

export function sharersOf(stored: readonly Stored[], declarationOf: DeclarationOf): Sharers {
  const mentioned = stored.map(({ d, exprs }) => {
    const out = new Set<Node>();
    for (const e of exprs) sharedNames(e, declarationOf, out);
    return [d, out] as const;
  });
  const memo = new Map<Node | undefined, ReadonlySet<Node>>();
  return (root) => {
    const known = memo.get(root);
    if (known !== undefined) return known;
    const sharers = new Set<Node>(root === undefined ? [] : [root]);
    for (let grew = true; grew;) {
      grew = false;
      for (const [d, reads] of mentioned) {
        const linked = [d, ...reads];
        if (!linked.some((x) => sharers.has(x)) || linked.every((x) => sharers.has(x))) continue;
        linked.forEach((x) => sharers.add(x));
        grew = true;
      }
    }
    memo.set(root, sharers);
    return sharers;
  };
}

export interface ElementReads {
  readonly stores: readonly ElementStore[];
  readonly sharers: Sharers;
}

export interface ElementSources {
  readonly values: readonly Expression[];
  readonly opaque: boolean;
}

function namedArray(e: Expression, declarationOf: DeclarationOf): Node | undefined {
  if (isIdentifier(e)) return declarationOf(e);
  return isPropertyAccessExpression(e) ? namespaceMemberOf(e) : undefined;
}

function inNamespace(d: VariableDeclaration): boolean {
  const statement = d.parent.parent;
  return isVariableStatement(statement) && isModuleBlock(statement.parent);
}

export function elementSources(
  array: Expression,
  reads: ElementReads,
  declarationOf: DeclarationOf,
  storedOf: (d: VariableDeclaration) => readonly (Expression | undefined)[],
): ElementSources | undefined {
  const root = bare(array);
  const d = namedArray(root, declarationOf);
  if (d === undefined || !isVariableDeclaration(d) || typedAggregate(d)) return undefined;
  const sharers = reads.sharers(d);
  const values: Expression[] = [];
  let opaque = false;
  let localElements = false;
  let namesMember = false;
  for (const s of reads.stores) {
    if (!sharers.has(declarationOf(s.root)!)) continue;
    localElements = true;
    if (s.exact) values.push(s.expr);
    else opaque = true;
  }
  for (const sharer of sharers) {
    if (!isVariableDeclaration(sharer)) {
      opaque = true;
      continue;
    }
    for (const stored of storedOf(sharer)) {
      const e = stored === undefined ? undefined : bare(stored);
      if (e !== undefined && isPropertyAccessExpression(e)) namesMember = true;
      if (e !== undefined && isArrayLiteralExpression(e)) {
        if (e.elements.some(isSpreadElement)) opaque = true;
        if (!inNamespace(sharer)) localElements = true;
        values.push(...e.elements);
      } else if (e === undefined || !sharers.has(namedArray(e, declarationOf)!)) {
        opaque = true;
      }
    }
  }
  const mixed = localElements && namesMember && !inNamespace(d);
  return { values, opaque: opaque || mixed };
}
