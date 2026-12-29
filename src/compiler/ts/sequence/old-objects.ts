import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { mapChildren, mapStmtExpr } from '../../../core/ir/visit.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan } from '../diagnostic.js';
import { isReference, objectBefore, runsAny, type Child } from './arguments.js';
import { listWalkedBy, methodWalking, walking } from './moved.js';
import { keyOf, placeOf } from './object-places.js';
import { namesOfCounter, partsBeforeATurn, readsAName } from './leaving-parts.js';
import { bind } from './names.js';
import { callSpanIn, callSpanInBody, listReadAt, listWalkedAt, textAt } from './shown-list.js';
import type { ObjectFate } from './object-writes.js';
import { pendingIn, waitingStatements } from './pending.js';
import { runMoved } from './run-moved.js';
import { isPlace, type Fn } from './writes.js';

type Index = Extract<Expr, { op: 'index' }>;
type For = Extract<Stmt, { s: 'for' }>;

function refuse(message: string, span: Stmt['span'], fn: Fn): void {
  if (fn.diagnostics.some((d) => d.message === message && d.start === span?.start)) return;
  fn.diagnostics.push(
    diagnosticAtSpan(fn.sourceFile, span, undefined, message, TS_CODES.UNSUPPORTED),
  );
}

const APART =
  'That is not supported yet. Let the call only write into the list, and put the new list in place ';

function refuseReplacedRead(read: Index, fn: Fn): void {
  const span = callSpanIn(read.idx, (call) => fn.byName.has(call.fn));
  const [call, list] = [textAt(span, fn), listReadAt(read.idx, span, fn.sourceFile)];
  refuse(
    `"${call}" may write into "${list}" and also put another list in its place, and "${list}[…]" ` +
      `reads the list from before, with what was written into it. ${APART}in a statement after ` +
      `this one, if this one does not read the new list.`,
    span ?? fn.self.span,
    fn,
  );
}

const refuseReplacedValue = (read: Index, fn: Fn): void => {
  const span = callSpanIn(read.idx, (call) => fn.byName.has(call.fn));
  const kind = read.base.type.kind === 'mat' ? 'matrix' : 'vector';
  const [call, value] = [textAt(span, fn), listReadAt(read.idx, span, fn.sourceFile)];
  refuse(
    `"${call}" may write into "${value}" and also put another ${kind} in its place, and ` +
      `"${value}[…]" reads the ${kind} from before. That is not supported yet. Take the index in a ` +
      `const on a line of its own first to read the new ${kind}, or take "${value}" in a const to ` +
      `read the one from before.`,
    span ?? fn.self.span,
    fn,
  );
};

const fateAtIndex = ({ base, idx }: Index, later: readonly Expr[], fn: Fn): ObjectFate =>
  fn.objects.fateOf(base, [idx, ...later], fn.self, waitingStatements(fn));

function valueBefore(read: Index, fn: Fn): Child {
  const { base: expr, idx } = read;
  const fate = runsAny([idx], fn) ? fateAtIndex(read, [], fn) : 'kept';
  if (fate === 'changed and replaced') refuseReplacedValue(read, fn);
  return { expr, place: !fate.endsWith('replaced') };
}

function writtenAfterIt(e: Expr, later: readonly Expr[], fn: Fn): Index | undefined {
  if (e.op === 'member') return writtenAfterIt(e.base, later, fn);
  if (e.op !== 'index') return undefined;
  const isLost = runsAny([e.idx], fn) && fateAtIndex(e, later, fn) === 'changed and replaced';
  return isLost ? e : writtenAfterIt(e.base, [e.idx, ...later], fn);
}

function refuseLost(read: Index, fn: Fn): void {
  const span = callSpanIn(read.idx, (call) => fn.byName.has(call.fn));
  const [call, held] = [textAt(span, fn), listReadAt(read.idx, span, fn.sourceFile)];
  refuse(
    `"${call}" may put another value in the place of "${held}", and a later index of the same ` +
      `read writes into "${held}", so what it writes into depends on the run. That is not ` +
      `supported yet. To read the new value, take "${call}" in a const on a line of its own first.`,
    span ?? fn.self.span,
    fn,
  );
}

export function indexParts(read: Index, fn: Fn): Child[] {
  const { base, idx } = read;
  if (isPlace(base) && readsAnOldObject(base, fn)) {
    const lost = runsAny([idx], fn) ? writtenAfterIt(base, [idx], fn) : undefined;
    if (lost !== undefined) refuseLost(lost, fn);
    return [{ expr: base }, { expr: idx }];
  }
  const object =
    isPlace(base) && !isReference(base.type)
      ? valueBefore(read, fn)
      : objectBefore(base, [idx], fn, () => refuseReplacedRead(read, fn));
  return [object, { expr: idx }];
}

export function readsAnOldObject(e: Expr, fn: Fn): boolean {
  if (e.op === 'member') return readsAnOldObject(e.base, fn);
  if (e.op !== 'index') return false;
  if (runsAny([e.idx], fn) && fateAtIndex(e, [], fn).endsWith('replaced')) return true;
  return readsAnOldObject(e.base, fn);
}

export function overTheOldList(loop: For, out: Stmt[], fn: Fn): For {
  const walked = listWalkedBy(loop);
  if (walked === undefined) return loop;
  const read = readOfElement(loop);
  const list = read?.base ?? walked;
  if (!isPlace(list)) return loop;
  const fateIn = (body: readonly Stmt[]): ObjectFate =>
    fn.objects.fateOf(list, [], fn.self, waitingStatements(fn), false, body);
  const isLate = (leaving: readonly Stmt[]): boolean =>
    read === undefined && readsLate(leaving, loop, (body) => fateIn(body).endsWith('replaced'));
  const again = partsBeforeATurn(loop, isLate);
  if (!fateIn(again).endsWith('replaced')) return loop;
  const method = methodWalking(loop);
  if (fateIn(read === undefined ? loop.body : again) === 'changed and replaced') {
    if (method !== undefined) {
      refuseReplacingMethod(method.shown, loop.span, fn);
      return loop;
    }
    const replaces = (x: Expr): boolean => fateIn([{ s: 'call', expr: x }]).endsWith('replaced');
    const call = textAt(callSpanInBody(loop.body, replaces), fn);
    const shown = listWalkedAt(loop.span, fn.sourceFile);
    refuse(
      `"${call}" replaces "${shown}", which this loop walks, and the body also writes into it. ` +
        `TypeScript walks the list from before, with what was written into it. ${APART}after the ` +
        `loop, if the loop does not read the new list.`,
      loop.span,
      fn,
    );
    return loop;
  }
  runMoved(pendingIn(list, fn), out, fn);
  const kept = bind(list, out, fn);
  return method === undefined
    ? withReadsOf(kept, loop)
    : withListOf(kept, list, method.captured, loop, fn);
}

const refuseReplacingMethod = (method: string, span: Stmt['span'], fn: Fn): void =>
  refuse(
    `The function that "${method}" runs may put another list in the place of the one that it ` +
      `walks, and it also writes into that list. TypeScript walks the list from before, with what ` +
      `was written into it. ${APART}after the call, if the function does not read the new list.`,
    span,
    fn,
  );

function withListOf(kept: Expr, list: Expr, captured: number, loop: For, fn: Fn): For {
  const keyIn = (e: Expr): string | undefined => {
    const place = placeOf(e, fn.locals);
    return place && keyOf(place);
  };
  const wanted = keyIn(list);
  const read = (e: Expr): Expr => {
    if (keyIn(e) === wanted) return kept;
    if (e.op !== 'call') return mapChildren(e, read);
    return { ...e, args: e.args.map((a, i) => (i < captured ? a : read(a))) };
  };
  const statement = (s: Stmt): Stmt => mapStmtExpr(s, read, statement);
  return { ...loop, body: loop.body.map(statement) };
}

function withReadsOf(kept: Expr, loop: For): For {
  const names = namesOfCounter(loop);
  const read = (e: Expr): Expr => {
    const x = mapChildren(e, read);
    const isElement = x.op === 'index' && x.idx.op === 'varref' && names.has(x.idx.name);
    return isElement ? { ...x, base: kept } : x;
  };
  const statement = (s: Stmt): Stmt => {
    const rewritten = mapStmtExpr(s, read, statement);
    const walked = listWalkedBy(s);
    return walked === undefined ? rewritten : walking({ ...rewritten }, read(walked));
  };
  return { ...loop, body: loop.body.map(statement) };
}

function readsLate(
  leaving: readonly Stmt[],
  loop: For,
  replaces: (body: readonly Stmt[]) => boolean,
): boolean {
  const names = namesOfCounter(loop);
  const isLateIn = (body: readonly Stmt[]): boolean => {
    const first = body.findIndex((s) => replaces([s]));
    if (first < 0) return false;
    if (body.slice(first + 1).some((s) => readsAName(s, names))) return true;
    const s = body[first]!;
    if (s.s !== 'if' || s.arms.some(({ cond }) => replaces([{ s: 'call', expr: cond }])))
      return readsAName(s, names);
    return [...s.arms.map((a) => a.body), s.elseBody ?? []].some(isLateIn);
  };
  return isLateIn(leaving);
}

function readOfElement(loop: For): Index | undefined {
  const [first] = loop.body;
  const read = first?.s === 'let' ? first.expr : first?.s === 'var' ? first.init : undefined;
  if (read?.op !== 'index' || read.idx.op !== 'varref') return undefined;
  return loop.init.s === 'var' && read.idx.name === loop.init.name ? read : undefined;
}
