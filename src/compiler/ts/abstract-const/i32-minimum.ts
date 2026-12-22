import ts from 'typescript';
import { calleeAt } from './callee-at.js';
import { arrivals, enclosingFunction } from './known-value/arrival.js';
import { KnownValues, type Call, type ValueReads } from './known-value/known-value.js';
import { decisionOf } from './known-value/bound.js';
import { usesOf } from './known-value/stores.js';
import { holdsMinimum, truth } from './known-value/value.js';
import { identifiersNamed } from './syntax-lookup.js';
import { skipParenNodes } from './written-syntax.js';

export type MinimumReads = ValueReads;

const DEPTH = 16;
const CONTEXTS = 256;

function callsOf(fn: ts.SignatureDeclaration): readonly ts.CallExpression[] {
  const named = ts.isFunctionDeclaration(fn)
    ? fn.name
    : ts.isVariableDeclaration(fn.parent)
      ? fn.parent.name
      : undefined;
  if (named === undefined || !ts.isIdentifier(named)) return [];
  return identifiersNamed(fn.getSourceFile(), named.text).flatMap((id) => {
    const p = id.parent;
    return ts.isCallExpression(p) &&
      p.expression === id &&
      p.questionDotToken === undefined &&
      calleeAt(named.text, id, Infinity) === fn
      ? [p]
      : [];
  });
}

const calledFrom = (call: Call | undefined, outermost: Call): Call =>
  call === undefined ? outermost : { ...call, from: calledFrom(call.from, outermost) };

const inChain = (call: Call | undefined, fn: ts.Node | undefined): boolean =>
  call !== undefined && (call.fn === fn || inChain(call.from, fn));

type Reached = 'always' | 'sometimes' | 'never';

function reached(
  n: ts.Node,
  call: Call | undefined,
  values: KnownValues,
  seen: ReadonlySet<ts.Node> = new Set(),
): Reached {
  const fn = enclosingFunction(n);
  if (fn === undefined) return 'always';
  if (seen.has(fn)) return 'sometimes';
  const found = arrivals(fn, [n], [], decisionOf(values, call));
  const here = found === 'unread' ? undefined : found.get(n);
  if (found !== 'unread' && here === undefined) return 'never';
  const inside = new Set([...seen, fn]);
  let up: readonly Reached[] = ['always'];
  if (call?.fn === fn) up = [reached(call.site, call.from, values)];
  else if (enclosingFunction(fn) !== undefined) {
    const sites = callsOf(fn);
    up = (sites.length === 0 ? [fn] : sites).map((at) => reached(at, call, values, inside));
  }
  if (up.every((r) => r === 'never')) return 'never';
  return here?.always === true && up.includes('always') ? 'always' : 'sometimes';
}

const isDirect = (e: ts.Expression): boolean => {
  const n = skipParenNodes(e);
  return ts.isIdentifier(n) || ts.isCallExpression(n);
};

function minimumIn(e: ts.Expression, call: Call | undefined, values: KnownValues): boolean {
  const n = skipParenNodes(e);
  if (ts.isConditionalExpression(n) && truth(values.at(n.condition, call)) === undefined) {
    const [yes, no] = [n.whenTrue, n.whenFalse].map((arm) => minimumIn(arm, call, values));
    return yes === true && no === true;
  }
  return holdsMinimum(values.at(n, call));
}

const valuesOf = new WeakMap<ts.SourceFile, KnownValues>();

export function provesI32Minimum(arg: ts.Expression, reads: MinimumReads): boolean {
  const sourceFile = arg.getSourceFile();
  const values = valuesOf.get(sourceFile) ?? new KnownValues(reads);
  valuesOf.set(sourceFile, values);
  values.begin();
  const pending: (Call | undefined)[] = [undefined];
  for (let i = 0; i < pending.length; i++) {
    const call = pending[i];
    if (minimumIn(arg, call, values)) {
      const r = reached(arg, call, values);
      if (r === 'always' || (r === 'sometimes' && call === undefined && isDirect(arg))) return true;
      continue;
    }
    for (const fn of values.freeIn(arg, call)) {
      for (const site of callsOf(fn)) {
        const from = enclosingFunction(site);
        if (pending.length >= CONTEXTS || from === fn || inChain(call, from)) continue;
        pending.push(calledFrom(call, { fn, site, from: undefined }));
      }
    }
  }
  return false;
}

const outer = (n: ts.Node): ts.Node | undefined => {
  let up = n.parent;
  while (up !== undefined && ts.isParenthesizedExpression(up)) up = up.parent;
  return up;
};

const isCall = (n: ts.Node | undefined, name: string): n is ts.CallExpression =>
  n !== undefined &&
  ts.isCallExpression(n) &&
  ts.isIdentifier(n.expression) &&
  n.expression.text === name;

export const reachesAbsOfI32 = (
  n: ts.Node,
  reads: MinimumReads,
  converted = false,
  depth = 0,
): boolean => {
  const up = outer(n);
  if (up === undefined || depth > DEPTH) return false;
  if (isCall(up, 'i32')) return reachesAbsOfI32(up, reads, true, depth + 1);
  if (isCall(up, 'abs')) return converted;
  if (!ts.isVariableDeclaration(up) || !ts.isIdentifier(up.name)) return false;
  const { names, stores } = usesOf(up, reads.declarationOf);
  return (
    stores.length === 0 && names.some((id) => reachesAbsOfI32(id, reads, converted, depth + 1))
  );
};
