import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { shownParamName } from '../lower/function-signature/pattern-parameter.js';
import { isCopy } from '../copied-value.js';
import { diagnosticAtSpan } from '../diagnostic.js';
import { functionValueSignature } from '../function-values/registry.js';
import { optionalInner } from '../optional.js';
import { isUnion } from '../union/registry.js';
import {
  hiddenPlacesGivenBy,
  objectsGivenBy,
  onePlaceGivenBy,
  type OnePlace,
} from './given-back.js';
import { isReadAtCall } from './moved.js';
import { isOrderedSelect } from './ordered-select.js';
import { pendingIn, waitingStatements } from './pending.js';
import { hasWrite, isPlace, placeArg, type Call, type Fn } from './writes.js';

export interface Child {
  readonly expr: Expr;
  readonly place?: boolean;
  readonly live?: boolean;
  readonly keptObject?: boolean;
  readonly givenBack?: OnePlace;
}

export function isReference(t: ShaderType): boolean {
  if (t.kind === 'array') return true;
  if (t.kind !== 'struct') return false;
  const inner = optionalInner(t);
  if (inner !== undefined) return isReference(inner);
  return !isUnion(t) && functionValueSignature(t) === undefined;
}

const isConstant = (e: Expr): boolean =>
  e.op === 'lit' || (e.op === 'construct' && e.args.every(isConstant));

interface Objects {
  readonly places: readonly Expr[];
  readonly settled: boolean;
  readonly fromCall?: boolean;
}

function objectsIn(e: Expr, fn: Fn, asksCalls: boolean): Objects {
  if (isCopy(e)) return { places: [], settled: false };
  if (isPlace(e)) return { places: [e], settled: true };
  if (isConstant(e)) return { places: [], settled: true };
  if (e.op === 'construct' && optionalInner(e.type) !== undefined)
    return objectsIn(e.args[0]!, fn, asksCalls);
  if (e.op !== 'select')
    return { places: asksCalls ? objectsGivenBy(e, fn) : [], settled: false, fromCall: true };
  const arms = [e.ifTrue, e.ifFalse];
  const inside = arms.map((arm) => objectsIn(arm, fn, asksCalls));
  const runs = arms.some((arm) => hasWrite(arm, fn) || pendingIn(arm, fn).length > 0);
  return {
    places: inside.flatMap((o) => o.places),
    fromCall: inside.some((o) => o.fromCall === true),
    settled: !runs && !isOrderedSelect(e) && inside.every((o) => o.settled),
  };
}

const readsBefore =
  `may write into it and also put another one in its place. The function then reads the object ` +
  `from before, with what was written into it, which is not supported yet. To read the new ` +
  `object, take the later argument in a const on a line of its own first. To read the object ` +
  `as it was, pass a copy of it.`;

const readsUnsure =
  `may write into it. Which object it is depends on the run, so the function reads a copy from ` +
  `before that write, which is not supported yet. To read what the later argument wrote, take ` +
  `that argument in a const on a line of its own first. To read the object as it was, pass a ` +
  `copy of it.`;

const writesBefore =
  `may put another one in its place. The function writes into the object from before, which is ` +
  `not supported yet here. To write into the new object, take the later argument in a const on a line of its own ` +
  `first. To write into an object that nothing else reads, pass a copy that a let holds.`;

export interface Defaults {
  readonly at: readonly number[];
  readonly replacing: number;
}

const parameterName = (call: Call, i: number, fn: Fn): string =>
  `"${shownParamName(fn.byName.get(call.fn)!.params[i]!)}"`;

function saidOfDefaults(call: Call, reason: string, { at, replacing }: Defaults, fn: Fn): string {
  const value = `take the value of ${parameterName(call, replacing, fn)}`;
  const names = at.map((i) => parameterName(call, i, fn)).join(' and ');
  const who = at.length === 1 ? `the default of ${names}` : `the defaults of ${names}`;
  const said = reason
    .replace('what the later argument wrote, take that argument', `what it wrote, ${value}`)
    .replace('take the later argument', value);
  return `${who} ${said}`;
}

function refuseLostObject(
  call: Call,
  i: number,
  fn: Fn,
  reason: string,
  defaults: Defaults | undefined,
): void {
  const span = call.span;
  const text = span && fn.sourceFile.text.slice(span.start, span.start + span.length);
  const shown = text === undefined ? 'A call' : `"${text}"`;
  const message =
    defaults === undefined
      ? `${shown} passes an object, and a later argument ${reason}`
      : `${shown} passes an object as ${parameterName(call, i, fn)}, and ` +
        saidOfDefaults(call, reason, defaults, fn);
  const known = fn.diagnostics.some((d) => d.message === message && d.start === span?.start);
  if (known) return;
  fn.diagnostics.push(
    diagnosticAtSpan(fn.sourceFile, span, undefined, message, TS_CODES.UNSUPPORTED),
  );
}

export const runsAny = (later: readonly Expr[], fn: Fn): boolean =>
  later.some((a) => hasWrite(a, fn) || pendingIn(a, fn).length > 0);

const rootOf = (e: Expr): string | undefined =>
  e.op === 'member' || e.op === 'index'
    ? rootOf(e.base)
    : e.op === 'varref' || e.op === 'param'
      ? e.name
      : undefined;

function isOfTheCaller(object: Expr, fn: Fn): boolean {
  const root = rootOf(object);
  const params = new Set(fn.self.params.map((p) => p.name));
  return fn.self.body.some(
    (s) =>
      s.s === 'var' &&
      s.name === root &&
      s.init !== undefined &&
      isPlace(s.init) &&
      params.has(rootOf(s.init)!),
  );
}

function mayGiveBack(call: Call, i: number, fn: Fn): boolean {
  const callee = fn.byName.get(call.fn);
  if (callee?.ret === undefined || !isReference(callee.ret)) return false;
  const { name } = callee.params[i]!;
  let found = false;
  const look = (e: Expr): Expr => {
    if (!isPlace(e)) return mapChildren(e, look);
    if (rootOf(e) === name && isReference(e.type)) found = true;
    return e;
  };
  const visit = (s: Stmt): void => {
    if (s.s === 'return' && s.expr !== undefined) look(s.expr);
    eachStmtExpr(s, () => undefined, visit);
  };
  callee.body.forEach(visit);
  return found;
}

const writesHidden = (expr: Expr, later: readonly Expr[], fn: Fn): boolean =>
  hiddenPlacesGivenBy(expr, fn).some((place) =>
    fn.objects.fateOf(place, later, fn.self, waitingStatements(fn), true).startsWith('changed'),
  );

function writtenArgument(
  call: Call,
  i: number,
  expr: Expr,
  later: readonly Expr[],
  fn: Fn,
  defaults: Defaults | undefined,
): Child {
  const byName = isReadAtCall(call.args[i]!) || !fn.byName.has(call.fn) || !isReference(expr.type);
  if (byName || !runsAny(later, fn)) return { expr, place: true };
  const fate = fn.objects.fateOf(expr, later, fn.self, waitingStatements(fn));
  const isApart = !mayGiveBack(call, i, fn) && !isOfTheCaller(expr, fn);
  if (fate === 'surely replaced' && isApart) return { expr, keptObject: true };
  if (fate.endsWith('replaced')) refuseLostObject(call, i, fn, writesBefore, defaults);
  return { expr, place: true };
}

export function objectBefore(
  expr: Expr,
  later: readonly Expr[],
  fn: Fn,
  refuse: (reason: string) => void,
): Child {
  if (!isReference(expr.type)) return { expr };
  const runs = runsAny(later, fn);
  const { places, settled, fromCall } = objectsIn(expr, fn, runs);
  const waiting = runs ? waitingStatements(fn) : new Map();
  const fates = runs ? places.map((o) => fn.objects.fateOf(o, later, fn.self, waiting)) : [];
  const written = fates.some((fate) => fate.startsWith('changed'));
  const replaced = fates.some((fate) => fate.endsWith('replaced'));
  const givenBack = written && !replaced && !settled ? onePlaceGivenBy(expr, fn) : undefined;
  if (givenBack !== undefined) return { expr, givenBack };
  if (!written && runs && writesHidden(expr, later, fn)) refuse(readsUnsure);
  if (written && (replaced || !settled))
    refuse(fromCall === true && !replaced ? readsUnsure : readsBefore);
  return { expr, place: settled && !replaced };
}

export function fatesBy(parts: readonly Expr[], object: Expr, fn: Fn): string[] {
  if (!isReference(object.type)) return [];
  const waiting = waitingStatements(fn);
  const { places } = objectsIn(object, fn, true);
  return places.map((place) => fn.objects.fateOf(place, parts, fn.self, waiting));
}

export function childOf(
  call: Call,
  i: number,
  expr: Expr,
  later: readonly Expr[],
  fn: Fn,
  defaults?: Defaults,
): Child {
  if (placeArg(call, i, fn)) return writtenArgument(call, i, expr, later, fn, defaults);
  if (isReadAtCall(call.args[i]!)) return { expr, live: true, place: isPlace(expr) };
  if (!fn.byName.has(call.fn)) return { expr };
  return objectBefore(expr, later, fn, (reason) => refuseLostObject(call, i, fn, reason, defaults));
}

export const argumentsOf = (call: Call, fn: Fn): Child[] =>
  call.args.map((expr, i) => childOf(call, i, expr, call.args.slice(i + 1), fn));
