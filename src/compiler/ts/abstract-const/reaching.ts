import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  FunctionLikeDeclaration,
  Identifier,
  Node,
  ParameterDeclaration,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isBlock,
  isCallExpression,
  isClassDeclaration,
  isDoStatement,
  isEmptyStatement,
  isExpressionStatement,
  isFunctionDeclaration,
  isFunctionLike,
  isIdentifier,
  isIfStatement,
  isInterfaceDeclaration,
  isIterationStatement,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isReturnStatement,
  isTypeAliasDeclaration,
  isVariableDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import type { Reading } from './reading.js';
import { nodeRunTable } from '../source-file/run-state.js';

export interface FlowSources {
  storeSites(d: VariableDeclaration): readonly Node[];
  declarationOf(id: Identifier): Node | undefined;
  keySites(d: VariableDeclaration, key: string): ReadonlySet<Node> | undefined;
}

export type JointStores = readonly (readonly (Node | undefined)[])[];

class Unsupported extends Error {}

const isStatementNode = (n: Node): boolean =>
  isBlock(n) || (n.kind >= SyntaxKind.FirstStatement && n.kind <= SyntaxKind.LastStatement);

const isAssignment = (k: SyntaxKind): boolean =>
  k >= SyntaxKind.FirstAssignment && k <= SyntaxKind.LastAssignment;

export function statementOf(node: Node): Node | undefined {
  for (let n: Node | undefined = node; n !== undefined; n = n.parent) {
    if (isStatementNode(n) && !isBlock(n)) return n;
  }
  return undefined;
}

function storeOf(s: Node): { site: Node; id: Identifier }[] {
  if (isVariableStatement(s)) {
    return s.declarationList.declarations.flatMap((d) =>
      isIdentifier(d.name) && d.initializer !== undefined ? [{ site: d, id: d.name }] : [],
    );
  }
  if (!isExpressionStatement(s)) return [];
  let e = s.expression;
  while (isParenthesizedExpression(e)) e = e.expression;
  let target: Expression | undefined;
  if (isBinaryExpression(e) && isAssignment(e.operatorToken.kind)) target = e.left;
  else if (
    (isPrefixUnaryExpression(e) || isPostfixUnaryExpression(e)) &&
    (e.operator === SyntaxKind.PlusPlusToken || e.operator === SyntaxKind.MinusMinusToken)
  ) {
    target = e.operand;
  }
  while (target !== undefined && isParenthesizedExpression(target)) target = target.expression;
  return target !== undefined && isIdentifier(target) ? [{ site: e, id: target }] : [];
}

function functionOf(n: Node): Node | undefined {
  for (let p: Node | undefined = n.parent; p !== undefined; p = p.parent) {
    if (isFunctionLike(p)) return p;
  }
  return undefined;
}

const cache = nodeRunTable<Node, Map<string, JointStores | undefined>>();
const pairSites = nodeRunTable<Node, boolean>();

const isTrackedLet = (d: Node): d is VariableDeclaration =>
  isVariableDeclaration(d) &&
  (d.parent.flags & NodeFlags.Let) !== 0 &&
  isVariableStatement(d.parent.parent);

function hasPairSite(fn: Node, src: FlowSources): boolean {
  const known = pairSites.get(fn);
  if (known !== undefined) return known;
  const declarationsIn = (e: Node): Node[] => {
    const out = new Set<Node>();
    const visit = (n: Node): void => {
      const d = isIdentifier(n) ? src.declarationOf(n) : undefined;
      if (d !== undefined && isTrackedLet(d)) out.add(d);
      n.forEachChild(visit);
    };
    visit(e);
    return [...out];
  };
  let found = false;
  const visit = (n: Node): void => {
    if (found) return;
    const operands =
      isBinaryExpression(n) && !isAssignment(n.operatorToken.kind)
        ? [n.left, n.right]
        : isCallExpression(n)
          ? [...n.arguments]
          : [];
    const sets = operands.map(declarationsIn);
    found = sets.some((a, i) =>
      sets.slice(i + 1).some((b) => a.some((x) => b.some((y) => x !== y))),
    );
    if (!found) n.forEachChild(visit);
  };
  visit(fn);
  pairSites.set(fn, found);
  return found;
}

export function jointStoresAt(
  decls: readonly VariableDeclaration[],
  at: Node,
  src: FlowSources,
): JointStores | undefined {
  const first = decls[0];
  if (first === undefined) return undefined;
  const fn = functionOf(first);
  const target = statementOf(at);
  if (fn === undefined || target === undefined || functionOf(at) !== fn) return undefined;
  if (
    !decls.every(
      (d) =>
        functionOf(d) === fn &&
        (d.parent.flags & NodeFlags.Let) !== 0 &&
        isVariableStatement(d.parent.parent),
    )
  ) {
    return undefined;
  }
  const key = `${decls.map((d) => d.pos).join(',')}@${target.pos}`;
  let byKey = cache.get(fn);
  if (byKey === undefined) cache.set(fn, (byKey = new Map()));
  if (byKey.has(key)) return byKey.get(key);
  const result = walk(decls, fn, target, src);
  byKey.set(key, result);
  return result;
}

type Entry = readonly (Node | undefined)[];

function walk(
  decls: readonly VariableDeclaration[],
  fn: Node,
  target: Node,
  src: FlowSources,
): JointStores | undefined {
  const body = (fn as FunctionLikeDeclaration).body;
  if (body === undefined || !isBlock(body)) return undefined;
  const visited = new Set<Node>();
  let recorded: Map<string, Entry> | undefined;
  const keyOf = (e: Entry): string => e.map((n) => (n === undefined ? '-' : n.pos)).join(',');
  const union = (...sets: readonly Map<string, Entry>[]): Map<string, Entry> => {
    const out = new Map<string, Entry>();
    for (const s of sets) for (const [k, e] of s) out.set(k, e);
    return out;
  };
  const record = (s: Map<string, Entry>): void => {
    recorded = recorded === undefined ? new Map(s) : union(recorded, s);
  };
  const loop = (
    ins: Map<string, Entry>,
    run: (head: Map<string, Entry>) => Map<string, Entry>,
  ): Map<string, Entry> => {
    let head = ins;
    for (;;) {
      const next = union(head, run(head));
      if (next.size === head.size) return head;
      head = next;
    }
  };
  const exec = (s: Node, ins: Map<string, Entry>): Map<string, Entry> => {
    if (s === target) record(ins);
    if (isBlock(s)) return s.statements.reduce((cur, c) => exec(c, cur), ins);
    if (isVariableStatement(s) || isExpressionStatement(s)) {
      let cur = ins;
      for (const { site, id } of storeOf(s)) {
        const i = decls.findIndex((d) => src.declarationOf(id) === d);
        if (i < 0) continue;
        visited.add(site);
        cur = new Map(
          [...cur.values()].map((e) => {
            const next = [...e];
            next[i] = site;
            return [keyOf(next), next] as const;
          }),
        );
      }
      return cur;
    }
    if (isIfStatement(s)) {
      const out = [exec(s.thenStatement, ins)];
      out.push(s.elseStatement === undefined ? ins : exec(s.elseStatement, ins));
      return union(...out);
    }
    if (isIterationStatement(s, false) && !isDoStatement(s)) {
      const head = loop(ins, (h) => exec(s.statement, h));
      if (s === target) record(head);
      return head;
    }
    if (isDoStatement(s)) {
      const out = loop(ins, (h) => exec(s.statement, h));
      const last = exec(s.statement, out);
      if (s === target) record(out);
      return last;
    }
    if (isReturnStatement(s)) return new Map();
    if (
      isEmptyStatement(s) ||
      isFunctionDeclaration(s) ||
      isClassDeclaration(s) ||
      isTypeAliasDeclaration(s) ||
      isInterfaceDeclaration(s)
    ) {
      return ins;
    }
    throw new Unsupported();
  };
  try {
    const start: Entry = decls.map(() => undefined);
    exec(body, new Map([[keyOf(start), start]]));
  } catch (e) {
    if (e instanceof Unsupported) return undefined;
    throw e;
  }
  if (recorded === undefined || recorded.size === 0) return undefined;
  for (const d of decls) {
    if (!src.storeSites(d).every((site) => visited.has(site))) return undefined;
  }
  return [...(recorded as Map<string, Entry>).values()];
}

export function coexist(a: Reading, b: Reading, at: Node, src: FlowSources): boolean {
  for (const [da, ka] of a.picks) {
    for (const [db, kb] of b.picks) {
      if (da === db || !isVariableDeclaration(da) || !isVariableDeclaration(db)) continue;
      const [sa, sb] = [src.keySites(da, ka), src.keySites(db, kb)];
      if (sa === undefined || sb === undefined) continue;
      const joint = jointStoresAt([da, db], at, src);
      if (
        joint !== undefined &&
        !joint.some(([x, y]) => x !== undefined && y !== undefined && sa.has(x) && sb.has(y))
      ) {
        return false;
      }
    }
  }
  return true;
}

function feedOf(at: Node, statement: Node): 'copy' | 'self' | undefined {
  let n: Node = at;
  while (isParenthesizedExpression(n.parent)) n = n.parent;
  const p = n.parent;
  if (storeOf(statement).length === 0) return undefined;
  if (
    (isVariableDeclaration(p) && p.initializer === n) ||
    (isBinaryExpression(p) && p.operatorToken.kind === SyntaxKind.EqualsToken && p.right === n)
  ) {
    return 'copy';
  }
  const self =
    (isBinaryExpression(p) && isAssignment(p.operatorToken.kind) && p.left === n) ||
    ((isPrefixUnaryExpression(p) || isPostfixUnaryExpression(p)) &&
      (p.operator === SyntaxKind.PlusPlusToken || p.operator === SyntaxKind.MinusMinusToken));
  return self ? 'self' : undefined;
}

export function reachingReadings(
  xs: Reading[],
  d: VariableDeclaration,
  at: Node,
  src: FlowSources,
): Reading[] {
  const statement = statementOf(at);
  const feed = statement === undefined ? undefined : feedOf(at, statement);
  if (feed === undefined) return xs;
  const fn = functionOf(d);
  if (feed === 'self' && (fn === undefined || !hasPairSite(fn, src))) return xs;
  const joint = jointStoresAt([d], at, src);
  if (joint === undefined) return xs;
  const reaching = new Set(joint.map(([x]) => x));
  const kept = xs.filter((x) => {
    const pick = x.picks.find(([n]) => n === d);
    const sites = pick === undefined ? undefined : src.keySites(d, pick[1]);
    return sites === undefined || [...sites].some((n) => reaching.has(n));
  });
  return kept.length > 0 ? kept : xs;
}

export function pickedAt(
  sites: Map<Node, Map<string, Set<Node>>>,
  d: VariableDeclaration | ParameterDeclaration,
  at: Node,
  x: Reading,
  key: string,
): Reading {
  const byKey = sites.get(d) ?? new Map<string, Set<Node>>();
  sites.set(d, byKey);
  byKey.set(key, (byKey.get(key) ?? new Set()).add(at));
  return { ...x, picks: [[d, key]] };
}

export const flowSourcesOf = (
  stores: (d: VariableDeclaration) => readonly { readonly at: Node }[],
  declarationOf: (id: Identifier) => Node | undefined,
  sites: ReadonlyMap<Node, ReadonlyMap<string, ReadonlySet<Node>>>,
): FlowSources => ({
  storeSites: (d) => stores(d).map((s) => s.at),
  declarationOf,
  keySites: (d, key) => sites.get(d)?.get(key),
});
