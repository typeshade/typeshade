import type { CallExpression, Expression, Node } from 'typescript/ast';
import {
  isCallExpression,
  isConditionalExpression,
  isIdentifier,
  isParenthesizedExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { arrivals, enclosingFunction, overlap } from './known-value/arrival.js';
import { KnownValues } from './known-value/known-value.js';
import type { ValueReads } from './known-value/leaf-value.js';
import { callsOf, type Call } from './known-value/calls.js';
import { decisionOf } from './known-value/run-time.js';
import { usesOf } from './known-value/stores.js';
import { holdsMinimum, truth } from './known-value/value.js';
import { fileRunTable } from '../source-file/run-state.js';
import { skipParenNodes } from './written-syntax.js';
import { callsConstructor } from './constructor-callee.js';

export type MinimumReads = ValueReads;

const DEPTH = 16;
const CONTEXTS = 256;

const calledFrom = (call: Call | undefined, outermost: Call): Call =>
  call === undefined ? outermost : { ...call, from: calledFrom(call.from, outermost) };

const inChain = (call: Call | undefined, fn: Node | undefined): boolean =>
  call !== undefined && (call.fn === fn || inChain(call.from, fn));

const outermostSite = (call: Call | undefined): Node | undefined =>
  call?.from === undefined ? call?.site : outermostSite(call.from);

type Reached = ReadonlySet<Node> | 'sometimes' | 'never';

function reached(
  n: Node,
  call: Call | undefined,
  values: KnownValues,
  seen: ReadonlySet<Node> = new Set(),
): Reached {
  const fn = enclosingFunction(n);
  if (fn === undefined) return new Set();
  if (seen.has(fn)) return 'sometimes';
  const found = arrivals(fn, [n], [], decisionOf(values, call));
  const here = found === 'unread' ? undefined : found.get(n);
  if (found !== 'unread' && here === undefined) return 'never';
  const inside = new Set([...seen, fn]);
  let up: readonly Reached[] = [new Set()];
  if (call?.fn === fn) up = [reached(call.site, call.from, values)];
  else if (enclosingFunction(fn) !== undefined) {
    const sites = callsOf(fn);
    up = sites.length === 0 ? ['sometimes'] : sites.map((at) => reached(at, call, values, inside));
  }
  if (up.every((r) => r === 'never')) return 'never';
  if (here?.always !== true) return 'sometimes';
  for (const r of up) {
    if (typeof r !== 'string' && !overlap(r, here.inputs)) return new Set([...r, ...here.inputs]);
  }
  return 'sometimes';
}

const isDirect = (e: Expression): boolean => {
  const n = skipParenNodes(e);
  return isIdentifier(n) || isCallExpression(n);
};

function minimumIn(e: Expression, call: Call | undefined, values: KnownValues): boolean {
  const n = skipParenNodes(e);
  if (isConditionalExpression(n) && truth(values.at(n.condition, call)) === undefined) {
    const [yes, no] = [n.whenTrue, n.whenFalse].map((arm) => minimumIn(arm, call, values));
    return yes === true && no === true;
  }
  return holdsMinimum(values.at(n, call));
}

const valuesOf = fileRunTable<KnownValues>();

export function provesI32Minimum(arg: Expression, reads: MinimumReads): boolean {
  const sourceFile = arg.getSourceFile();
  const values = valuesOf.get(sourceFile) ?? new KnownValues(reads);
  valuesOf.set(sourceFile, values);
  values.begin();
  const pending: (Call | undefined)[] = [undefined];
  for (let i = 0; i < pending.length; i++) {
    const call = pending[i];
    let callees = values.freeIn(arg, call);
    if (minimumIn(arg, call, values)) {
      const r = reached(arg, call, values);
      if (typeof r !== 'string' || (r === 'sometimes' && call === undefined && isDirect(arg)))
        return true;
      const outermost = enclosingFunction(outermostSite(call) ?? arg);
      callees = new Set(r === 'sometimes' && outermost !== undefined ? [outermost] : []);
    }
    for (const fn of callees) {
      for (const site of callsOf(fn)) {
        const from = enclosingFunction(site);
        if (pending.length >= CONTEXTS || from === fn || inChain(call, from)) continue;
        pending.push(calledFrom(call, { fn, site, from: undefined }));
      }
    }
  }
  return false;
}

const outer = (n: Node): Node | undefined => {
  let up = n.parent;
  while (up !== undefined && isParenthesizedExpression(up)) up = up.parent;
  return up;
};

const isCall = (n: Node | undefined, name: string): n is CallExpression =>
  n !== undefined &&
  isCallExpression(n) &&
  isIdentifier(n.expression) &&
  n.expression.text === name;

export const reachesAbsOfI32 = (
  n: Node,
  reads: MinimumReads,
  converted = false,
  depth = 0,
): boolean => {
  const up = outer(n);
  if (up === undefined || depth > DEPTH) return false;
  if (callsConstructor(up, /^i32$/)) return reachesAbsOfI32(up, reads, true, depth + 1);
  if (isCall(up, 'abs')) return converted;
  if (!isVariableDeclaration(up) || !isIdentifier(up.name)) return false;
  const { names, stores } = usesOf(up, reads.declarationOf);
  return (
    stores.length === 0 && names.some((id) => reachesAbsOfI32(id, reads, converted, depth + 1))
  );
};
