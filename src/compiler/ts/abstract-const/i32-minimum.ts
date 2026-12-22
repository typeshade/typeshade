import ts from 'typescript';
import { calleeAt } from './callee-at.js';
import { arrivalAt, enclosingFunction } from './known-value/arrival.js';
import { KnownValues, type Call, type ValueReads } from './known-value/known-value.js';
import { holdsMinimum, truth } from './known-value/value.js';
import { identifiersNamed } from './syntax-lookup.js';
import { skipParenNodes } from './written-syntax.js';

export interface MinimumReads extends ValueReads {
  readonly reassignedAnywhere: (d: ts.VariableDeclaration) => boolean;
}

const isTarget = (n: ts.Node, p: ts.Node): boolean =>
  (ts.isBinaryExpression(p) &&
    p.left === n &&
    p.operatorToken.kind === ts.SyntaxKind.EqualsToken) ||
  ((ts.isForOfStatement(p) || ts.isForInStatement(p)) && p.initializer === n);

const writtenByPattern = (id: ts.Node): boolean => {
  let n: ts.Node = id;
  for (let p = n.parent; p !== undefined; n = p, p = n.parent) {
    if (n !== id && isTarget(n, p)) return true;
    const passes =
      ts.isParenthesizedExpression(p) ||
      ts.isSpreadElement(p) ||
      ts.isArrayLiteralExpression(p) ||
      ts.isObjectLiteralExpression(p) ||
      ts.isShorthandPropertyAssignment(p) ||
      (ts.isPropertyAssignment(p) && p.initializer === n);
    if (!passes) return n !== id && isTarget(n, p);
  }
  return false;
};

const patternAssigned = (d: ts.VariableDeclaration, reads: MinimumReads): boolean =>
  ts.isIdentifier(d.name) &&
  identifiersNamed(d.getSourceFile(), d.name.text).some(
    (id) => id !== d.name && writtenByPattern(id) && reads.declarationOf(id.text, id) === d,
  );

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

function reached(n: ts.Node, call: Call | undefined, values: KnownValues): boolean {
  const fn = enclosingFunction(n);
  if (fn === undefined) return true;
  const arrival = arrivalAt(n, [], [], (c) => truth(values.at(c, call)));
  if (arrival === undefined) return false;
  if (call !== undefined && (arrival === 'unread' || !arrival.always)) return false;
  if (call === undefined) return true;
  return call.fn === fn ? reached(call.site, call.from, values) : reached(fn, call, values);
}

function minimumIn(e: ts.Expression, call: Call | undefined, values: KnownValues): boolean {
  const n = skipParenNodes(e);
  if (ts.isConditionalExpression(n) && truth(values.at(n.condition, call)) === undefined) {
    const [yes, no] = [n.whenTrue, n.whenFalse].map((arm) => minimumIn(arm, call, values));
    return yes === true && no === true;
  }
  return holdsMinimum(values.at(n, call));
}

export function provesI32Minimum(arg: ts.Expression, reads: MinimumReads): boolean {
  const values = new KnownValues(reads);
  const pending: (Call | undefined)[] = [undefined];
  for (let i = 0; i < pending.length; i++) {
    const call = pending[i];
    values.free.clear();
    if (minimumIn(arg, call, values)) {
      if (reached(arg, call, values)) return true;
      continue;
    }
    for (const fn of [...values.free]) {
      for (const site of callsOf(fn)) {
        const from = enclosingFunction(site);
        if (pending.length >= CONTEXTS || from === fn || inChain(call, from)) continue;
        pending.push(calledFrom(call, { fn, site, from: undefined }));
      }
    }
  }
  return false;
}

const referencesOf = (d: ts.VariableDeclaration, reads: MinimumReads): readonly ts.Identifier[] =>
  ts.isIdentifier(d.name)
    ? identifiersNamed(d.getSourceFile(), d.name.text).filter(
        (id) => id !== d.name && reads.declarationOf(id.text, id) === d,
      )
    : [];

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
  if (
    ts.isVariableDeclaration(up) &&
    ts.isIdentifier(up.name) &&
    !reads.reassignedAnywhere(up) &&
    !patternAssigned(up, reads)
  ) {
    return referencesOf(up, reads).some((id) => reachesAbsOfI32(id, reads, converted, depth + 1));
  }
  return false;
};
