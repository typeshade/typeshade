import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { TS_CODES } from '../codes.js';
import { isCopy } from '../copied-value.js';
import { standsForNoArgument } from './moved.js';
import { diagnosticAtSpan } from '../diagnostic.js';
import { unionMembers } from '../union/registry.js';
import { optionalInner } from '../optional.js';
import {
  hiddenPlacesGivenBy,
  objectsGivenBy,
  onePlaceGivenBy,
  type OnePlace,
} from './given-back.js';
import { isSteadyStep } from './given-steps.js';
import { isReadAtCall } from './moved.js';
import {
  isOfAReplacedObject,
  isReference,
  readsAnOldObject,
  runsAny,
  writtenAfterIt,
} from './old-reads.js';
import { isOrderedSelect } from './ordered-select.js';
import { pendingIn, waitingStatements } from './pending.js';
import { isBuiltUnion, isConstant, slotsOf, valuesOfTemp } from './union-slots.js';
import { hasWrite, isPlace, placeArg, type Call, type Fn } from './writes.js';

export interface Child {
  readonly expr: Expr;
  readonly place?: boolean;
  readonly live?: boolean;
  readonly keptObject?: boolean;
  readonly givenBack?: OnePlace;
}

export const isTheSameLater = (e: Expr): boolean =>
  e.op === 'constref' || e.op === 'overrideref' || isConstant(e);

interface Objects {
  readonly places: readonly Expr[];
  readonly settled: boolean;
  readonly fromCall?: boolean;
}

const isSlotOfUnion = (e: Expr): boolean =>
  e.op === 'member' && unionMembers(e.base.type) !== undefined && isPlace(e);

const objectInSlot = (slot: Expr, fn: Fn, asksCalls: boolean): Objects =>
  isReference(slot.type)
    ? objectsIn(slot, fn, asksCalls)
    : { places: [], settled: isConstant(slot) || isSlotOfUnion(slot) };

function objectsIn(e: Expr, fn: Fn, asksCalls: boolean): Objects {
  if (isCopy(e)) return { places: [], settled: false };
  if (isPlace(e)) {
    if (valuesOfTemp(e, fn) === undefined) return { places: [e], settled: true };
    return { places: asksCalls ? objectsGivenBy(e, fn) : [], settled: false, fromCall: true };
  }
  if (isConstant(e)) return { places: [], settled: true };
  if (e.op === 'construct' && optionalInner(e.type) !== undefined)
    return objectsIn(e.args[0]!, fn, asksCalls);
  if (isBuiltUnion(e)) {
    const slots = slotsOf(e).map((slot) => objectInSlot(slot, fn, asksCalls));
    return {
      places: slots.flatMap((o) => o.places),
      fromCall: slots.some((o) => o.fromCall === true),
      settled: slots.some((o) => o.places.length > 0) && slots.every((o) => o.settled),
    };
  }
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
  `a later argument may write into it and also put another one in its place. The function then reads the object ` +
  `from before, with what was written into it, which is not supported yet. To read the new ` +
  `object, take the later argument in a const on a line of its own first. To read the object ` +
  `as it was, pass a copy of it.`;

const readsLeft =
  `an index that finds it may put another one in its place, and a later argument may write into ` +
  `it. The function then reads the object from before, with what was written into it, which is ` +
  `not supported yet. To read the new object, take the index in a const on a line of its own first.`;

const readsUnsure =
  `a later argument may write into it. Which object it is depends on the run, so the function reads a copy from ` +
  `before that write, which is not supported yet. To read what the later argument wrote, take ` +
  `that argument in a const on a line of its own first. To read the object as it was, pass a ` +
  `copy of it.`;

const writesBefore =
  `a later argument may put another one in its place. The function writes into the object from before, which is ` +
  `not supported yet here. To write into the new object, take the later argument in a const on a line of its own ` +
  `first. To write into an object that nothing else reads, pass a copy that a let holds.`;

const writesUnsure =
  `an index that finds it may put another one in its place. The function writes into the object ` +
  `from before, which is not supported yet here. To write into the new object, take the index in ` +
  `a const on a line of its own first.`;

const written = (call: Call, fn: Fn): string => {
  const span = call.span;
  const text = span && fn.sourceFile.text.slice(span.start, span.start + span.length);
  return text === undefined ? 'A call' : `"${text}"`;
};

function refuseAtCall(call: Call, fn: Fn, message: string): void {
  const span = call.span;
  const known = fn.diagnostics.some((d) => d.message === message && d.start === span?.start);
  if (known) return;
  fn.diagnostics.push(
    diagnosticAtSpan(fn.sourceFile, span, undefined, message, TS_CODES.UNSUPPORTED),
  );
}

const refuseLostObject = (call: Call, fn: Fn, reason: string): void =>
  refuseAtCall(call, fn, `${written(call, fn)} passes an object, and ` + reason);

function isSaidEarly(call: Call, fn: Fn): boolean {
  const { start, length } = call.span ?? { start: 0, length: 0 };
  return fn.diagnostics.some(
    (d) =>
      d.start !== undefined &&
      d.start >= start &&
      d.start < start + length &&
      d.message.includes('would be read before that argument runs'),
  );
}

export function refuseOvertakenDefault(call: Call, fn: Fn): void {
  if (isSaidEarly(call, fn)) return;
  refuseAtCall(
    call,
    fn,
    `${written(call, fn)} passes an object that a default writes, and a later argument shares ` +
      'what a default reads or writes. The default would run before that argument: that is not ' +
      'supported yet (change 0162). Take the later argument, or a copy of it, in a const on a line ' +
      'of its own first.',
  );
}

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

function writtenArgument(call: Call, i: number, later: readonly Expr[], fn: Fn): Child {
  const expr = call.args[i]!;
  const byName = isReadAtCall(expr) || !fn.byName.has(call.fn) || !isReference(expr.type);
  if (!byName && readsAnOldObject(expr, fn)) {
    const isLeft = !mayGiveBack(call, i, fn) && isOfAReplacedObject(expr, fn);
    if (!isLeft && writtenAfterIt(expr, [], fn) === undefined)
      refuseLostObject(call, fn, writesUnsure);
    return { expr, keptObject: true };
  }
  if (byName || !runsAny(later, fn)) return { expr, place: true };
  const fate = fn.objects.fateOf(expr, later, fn.self, waitingStatements(fn));
  const isApart = !mayGiveBack(call, i, fn) && !isOfTheCaller(expr, fn);
  if (fate === 'surely replaced' && isApart) return { expr, keptObject: true };
  if (fate.endsWith('replaced')) refuseLostObject(call, fn, writesBefore);
  return { expr, place: true };
}

const heldIn = (e: Expr): Expr =>
  e.op === 'construct' && optionalInner(e.type) !== undefined ? heldIn(e.args[0]!) : e;

export function objectBefore(
  expr: Expr,
  later: readonly Expr[],
  fn: Fn,
  refuse: (reason: string) => void,
): Child {
  if (!isReference(expr.type)) return { expr };
  const runs = runsAny(later, fn);
  const place = heldIn(expr);
  if (isPlace(place) && readsAnOldObject(place, fn)) {
    const isSaid = writtenAfterIt(place, [], fn) !== undefined;
    if (runs && !isSaid && writtenAfterIt(place, later, fn) !== undefined) refuse(readsLeft);
    return { expr };
  }
  const { places, settled, fromCall } = objectsIn(expr, fn, runs);
  const waiting = runs ? waitingStatements(fn) : new Map();
  const fates = runs ? places.map((o) => fn.objects.fateOf(o, later, fn.self, waiting)) : [];
  const written = fates.some((fate) => fate.startsWith('changed'));
  const replaced = fates.some((fate) => fate.endsWith('replaced'));
  const isLeft =
    !settled &&
    places.some((o) => fn.objects.fateOf(o, [expr], fn.self, waiting).endsWith('replaced'));
  const run = [expr, ...later];
  const givenBack =
    written && !replaced && !settled && !isLeft
      ? onePlaceGivenBy(expr, fn, (step) => isSteadyStep(step, run, fn))
      : undefined;
  if (givenBack !== undefined) return { expr, givenBack };
  if (!written && runs && writesHidden(expr, later, fn)) refuse(readsUnsure);
  if (written && (replaced || !settled))
    refuse(fromCall === true && !replaced ? readsUnsure : readsBefore);
  return { expr, place: settled && !replaced };
}

const isOwnObject = (e: Expr): boolean =>
  standsForNoArgument(e) && (e.op === 'construct' || e.op === 'call');

export function argumentsOf(call: Call, fn: Fn): Child[] {
  return call.args.map((expr, i) => {
    const later = call.args.slice(i + 1);
    const isInout = fn.byName.get(call.fn)?.params[i]?.mode === 'inout';
    if (isInout && isOwnObject(expr)) return { expr, keptObject: true };
    if (placeArg(call, i, fn)) return writtenArgument(call, i, later, fn);
    if (isReadAtCall(expr)) return { expr, live: true, place: isPlace(expr) };
    if (!fn.byName.has(call.fn)) return { expr };
    return objectBefore(expr, later, fn, (reason) => refuseLostObject(call, fn, reason));
  });
}
