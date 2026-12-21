import ts from 'typescript';
import { skipParenUp } from './syntax-lookup.js';
import { destructuringSource } from './written-syntax.js';

export interface ElementStore {
  readonly root: ts.Identifier;
  readonly expr: ts.Expression;
}

function rootOf(n: ts.Expression): ts.Identifier | undefined {
  let root = n;
  while (ts.isElementAccessExpression(root) || ts.isParenthesizedExpression(root)) {
    root = root.expression;
  }
  return ts.isIdentifier(root) ? root : undefined;
}

function filled(n: ts.Node): ElementStore | undefined {
  if (!ts.isCallExpression(n) || n.arguments.length === 0) return undefined;
  const callee = n.expression;
  if (!ts.isPropertyAccessExpression(callee) || callee.name.text !== 'fill') return undefined;
  const root = rootOf(callee.expression);
  return root === undefined ? undefined : { root, expr: n.arguments[0]! };
}

export function elementStore(n: ts.Node): ElementStore | undefined {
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
    return { root, expr: p.right };
  }
  const pattern = destructuringSource(up);
  return pattern === undefined ? undefined : { root, expr: pattern };
}

interface Stored {
  readonly d: ts.Node;
  readonly exprs: readonly ts.Expression[];
}

export function sharersOf(
  stored: readonly Stored[],
  declarationOf: (id: ts.Identifier) => ts.Node | undefined,
): (root: ts.Node | undefined) => ReadonlySet<ts.Node> {
  const mentioned = stored.map(({ d, exprs }) => {
    const out = new Set<ts.Node>();
    const visit = (n: ts.Node): void => {
      const found = ts.isIdentifier(n) ? declarationOf(n) : undefined;
      if (found !== undefined) out.add(found);
      ts.forEachChild(n, visit);
    };
    exprs.forEach(visit);
    return [d, out] as const;
  });
  return (root) => {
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
    return sharers;
  };
}
