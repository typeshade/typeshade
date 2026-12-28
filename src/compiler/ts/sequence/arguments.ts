import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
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
import { isReadAtCall, listWalkedBy, objectWorkedOn } from './moved.js';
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

function isReference(t: ShaderType): boolean {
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

function refuseLostObject(call: Call, fn: Fn, reason: string): void {
  const span = call.span;
  const text = span && fn.sourceFile.text.slice(span.start, span.start + span.length);
  const message =
    `${text === undefined ? 'A call' : `"${text}"`} passes an object, and a later argument ` +
    reason;
  const known = fn.diagnostics.some((d) => d.message === message && d.start === span?.start);
  if (known) return;
  fn.diagnostics.push(
    diagnosticAtSpan(fn.sourceFile, span, undefined, message, TS_CODES.UNSUPPORTED),
  );
}

type Index = Extract<Expr, { op: 'index' }>;

function refuseReplacedRead(read: Index, fn: Fn): void {
  const message =
    'An index in this statement may write into the list that it reads and also put another one ' +
    'in its place, which is not supported yet. Take the index in a const on a line of its own first.';
  if (fn.diagnostics.some((d) => d.message === message)) return;
  const span = read.idx.op === 'call' ? read.idx.span : undefined;
  fn.diagnostics.push(
    diagnosticAtSpan(fn.sourceFile, span, undefined, message, TS_CODES.UNSUPPORTED),
  );
}

const runsAny = (later: readonly Expr[], fn: Fn): boolean =>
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

function writtenArgument(call: Call, i: number, later: readonly Expr[], fn: Fn): Child {
  const expr = call.args[i]!;
  const byName = isReadAtCall(expr) || !fn.byName.has(call.fn) || !isReference(expr.type);
  if (byName || !runsAny(later, fn)) return { expr, place: true };
  const fate = fn.objects.fateOf(expr, later, fn.self, waitingStatements(fn));
  const isApart = !mayGiveBack(call, i, fn) && !isOfTheCaller(expr, fn);
  if (fate === 'surely replaced' && isApart) return { expr, keptObject: true };
  if (fate.endsWith('replaced')) refuseLostObject(call, fn, writesBefore);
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

const objectOfIndex = (read: Index, fn: Fn): Child =>
  objectBefore(read.base, [read.idx], fn, () => refuseReplacedRead(read, fn));

export function refuseReplacedWork(call: Call, fn: Fn): void {
  const object = objectWorkedOn(call);
  if (object === undefined || !runsAny(call.args, fn)) return;
  const fate = fn.objects.fateOf(object, call.args, fn.self, waitingStatements(fn));
  if (fate.endsWith('replaced')) refuseLostObject(call, fn, writesBefore);
}

export function refuseReplacedTarget(
  { target, expr, span }: Extract<Stmt, { s: 'assign' | 'assignOp' }>,
  fn: Fn,
): void {
  const waiting = waitingStatements(fn);
  if (waiting.size === 0) return;
  const indexes: Expr[] = [];
  let isReplaced = false;
  for (let at = target; at.op === 'index' || at.op === 'member'; at = at.base) {
    if (at.op === 'index') indexes.unshift(at.idx);
    const fate = fn.objects.fateOf(at.base, [...indexes, expr], fn.self, waiting);
    if (fate.endsWith('replaced')) isReplaced = true;
  }
  const isSaid = fn.diagnostics.some(
    (d) =>
      d.code === TS_CODES.UNSUPPORTED &&
      span !== undefined &&
      d.start !== undefined &&
      d.start >= span.start &&
      d.start <= span.start + span.length,
  );
  if (!isReplaced || isSaid) return;
  const message =
    'This statement writes into an object, and a function that it runs may put another one in its ' +
    'place. TypeScript writes into the object from before, which is not supported yet.';
  fn.diagnostics.push(
    diagnosticAtSpan(fn.sourceFile, span, undefined, message, TS_CODES.UNSUPPORTED),
  );
}

export function walkedList(loop: Stmt, body: readonly Stmt[], fn: Fn): Expr | undefined {
  const list = listWalkedBy(loop);
  if (list === undefined || !isPlace(list)) return undefined;
  const fate = fn.objects.fateOf(list, [], fn.self, waitingStatements(fn), false, body);
  if (fate === 'changed and replaced') {
    const message =
      'This loop may write into the list that it walks and also put another one in its place, ' +
      'which is not supported yet. Loop over the indexes.';
    fn.diagnostics.push(
      diagnosticAtSpan(fn.sourceFile, loop.span, undefined, message, TS_CODES.UNSUPPORTED),
    );
  }
  return fate.endsWith('replaced') ? list : undefined;
}

export function indexParts(read: Index, fn: Fn): Child[] {
  const isLive = isPlace(read.base) && !isReference(read.base.type);
  const object = isLive ? { expr: read.base, place: true } : objectOfIndex(read, fn);
  return [object, { expr: read.idx }];
}

export function holdsAnOldObject(e: Expr, fn: Fn): boolean {
  if (e.op === 'member') return holdsAnOldObject(e.base, fn);
  if (e.op !== 'index') return false;
  const isRun = isReference(e.base.type) && runsAny([e.idx], fn);
  const fate = isRun ? fn.objects.fateOf(e.base, [e.idx], fn.self, waitingStatements(fn)) : 'kept';
  return fate.endsWith('replaced') || holdsAnOldObject(e.base, fn);
}

export function argumentsOf(call: Call, fn: Fn): Child[] {
  return call.args.map((expr, i) => {
    const later = call.args.slice(i + 1);
    if (placeArg(call, i, fn)) return writtenArgument(call, i, later, fn);
    if (isReadAtCall(expr)) return { expr, live: true, place: isPlace(expr) };
    if (!fn.byName.has(call.fn)) return { expr };
    return objectBefore(expr, later, fn, (reason) => refuseLostObject(call, fn, reason));
  });
}
