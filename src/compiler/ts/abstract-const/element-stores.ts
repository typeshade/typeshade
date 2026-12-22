import ts from 'typescript';
import { namespaceMemberOf } from '../file-function.js';
import { skipParenUp } from './syntax-lookup.js';
import { destructuringSource, skipParenNodes } from './written-syntax.js';

export interface ElementStore {
  readonly root: ts.Identifier;
  readonly expr: ts.Expression;
  readonly exact: boolean;
}

type DeclarationOf = (id: ts.Identifier) => ts.Node | undefined;

const TYPED_AGGREGATE = /^(vec[234]|mat[234](x[234])?|array)[fiuh]?$/;

function typedAggregate(d: ts.Node | undefined): boolean {
  if (d === undefined || !ts.isVariableDeclaration(d) || d.initializer === undefined) return false;
  const init = skipParenNodes(d.initializer);
  return (
    ts.isCallExpression(init) &&
    ts.isIdentifier(init.expression) &&
    TYPED_AGGREGATE.test(init.expression.text)
  );
}

function bare(e: ts.Expression): ts.Expression {
  let n = e;
  while (
    ts.isParenthesizedExpression(n) ||
    ts.isNonNullExpression(n) ||
    ts.isAsExpression(n) ||
    ts.isSatisfiesExpression(n) ||
    ts.isTypeAssertionExpression(n)
  ) {
    n = n.expression;
  }
  return n;
}

function rootOf(n: ts.Expression): ts.Identifier | undefined {
  let root = bare(n);
  while (ts.isElementAccessExpression(root)) root = bare(root.expression);
  return ts.isIdentifier(root) ? root : undefined;
}

function filled(n: ts.Node): ElementStore | undefined {
  if (!ts.isCallExpression(n) || n.arguments.length === 0) return undefined;
  const callee = n.expression;
  if (!ts.isPropertyAccessExpression(callee) || callee.name.text !== 'fill') return undefined;
  const root = rootOf(callee.expression);
  if (root === undefined) return undefined;
  return { root, expr: n.arguments[0]!, exact: bare(callee.expression) === root };
}

function storeAt(n: ts.Node): ElementStore | undefined {
  if (!ts.isElementAccessExpression(n)) return filled(n);
  const root = rootOf(n);
  if (root === undefined) return undefined;
  const up = skipParenUp(n);
  const p = up.parent;
  if (
    ts.isBinaryExpression(p) &&
    p.left === up &&
    p.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
    p.operatorToken.kind <= ts.SyntaxKind.LastAssignment
  ) {
    const exact = p.operatorToken.kind === ts.SyntaxKind.EqualsToken && bare(n.expression) === root;
    return { root, expr: p.right, exact };
  }
  const pattern = destructuringSource(up);
  return pattern === undefined ? undefined : { root, expr: pattern, exact: false };
}

export function elementStore(n: ts.Node, declarationOf: DeclarationOf): ElementStore | undefined {
  const store = storeAt(n);
  return store === undefined || typedAggregate(declarationOf(store.root)) ? undefined : store;
}

interface Stored {
  readonly d: ts.Node;
  readonly exprs: readonly ts.Expression[];
}

function sharedNames(e: ts.Expression, declarationOf: DeclarationOf, out: Set<ts.Node>): void {
  const n = bare(e);
  if (ts.isIdentifier(n)) {
    const found = declarationOf(n);
    if (found !== undefined) out.add(found);
  } else if (ts.isPropertyAccessExpression(n)) {
    const found = namespaceMemberOf(n);
    if (found !== undefined) out.add(found);
  } else if (ts.isConditionalExpression(n)) {
    sharedNames(n.whenTrue, declarationOf, out);
    sharedNames(n.whenFalse, declarationOf, out);
  } else if (ts.isCallExpression(n)) {
    for (const a of n.arguments) sharedNames(a, declarationOf, out);
  }
}

export type Sharers = (root: ts.Node | undefined) => ReadonlySet<ts.Node>;

export function sharersOf(stored: readonly Stored[], declarationOf: DeclarationOf): Sharers {
  const mentioned = stored.map(({ d, exprs }) => {
    const out = new Set<ts.Node>();
    for (const e of exprs) sharedNames(e, declarationOf, out);
    return [d, out] as const;
  });
  const memo = new Map<ts.Node | undefined, ReadonlySet<ts.Node>>();
  return (root) => {
    const known = memo.get(root);
    if (known !== undefined) return known;
    const sharers = new Set<ts.Node>(root === undefined ? [] : [root]);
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
  readonly values: readonly ts.Expression[];
  readonly opaque: boolean;
}

function namedArray(e: ts.Expression, declarationOf: DeclarationOf): ts.Node | undefined {
  if (ts.isIdentifier(e)) return declarationOf(e);
  return ts.isPropertyAccessExpression(e) ? namespaceMemberOf(e) : undefined;
}

function inNamespace(d: ts.VariableDeclaration): boolean {
  const statement = d.parent.parent;
  return ts.isVariableStatement(statement) && ts.isModuleBlock(statement.parent);
}

export function elementSources(
  array: ts.Expression,
  reads: ElementReads,
  declarationOf: DeclarationOf,
  storedOf: (d: ts.VariableDeclaration) => readonly (ts.Expression | undefined)[],
): ElementSources | undefined {
  const root = bare(array);
  const d = namedArray(root, declarationOf);
  if (d === undefined || !ts.isVariableDeclaration(d) || typedAggregate(d)) return undefined;
  const sharers = reads.sharers(d);
  const values: ts.Expression[] = [];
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
    if (!ts.isVariableDeclaration(sharer)) {
      opaque = true;
      continue;
    }
    for (const stored of storedOf(sharer)) {
      const e = stored === undefined ? undefined : bare(stored);
      if (e !== undefined && ts.isPropertyAccessExpression(e)) namesMember = true;
      if (e !== undefined && ts.isArrayLiteralExpression(e)) {
        if (e.elements.some(ts.isSpreadElement)) opaque = true;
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
