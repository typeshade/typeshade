import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, mapChildren, mapStmtExpr } from '../../../core/ir/visit.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan } from '../diagnostic.js';
import { isReference, objectBefore, runsAny, type Child } from './arguments.js';
import { listWalkedBy, walking } from './moved.js';
import { namesOfCounter, partsBeforeATurn, readsAName } from './leaving-parts.js';
import { bind } from './names.js';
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

function firstSpanIn(e: Expr): Stmt['span'] {
  let found: Stmt['span'];
  eachExpr(e, (x) => {
    if (x.op === 'call') found ??= x.span;
  });
  return found;
}

const refuseReplacedRead = (read: Index, fn: Fn): void =>
  refuse(
    'This index may write into the list that it reads from and also put another list in its ' +
      'place. TypeScript reads the list from before, with what was written into it, which is ' +
      'not supported yet. To read the new list, take the index in a const on a line of its own ' +
      'first.',
    firstSpanIn(read.idx) ?? fn.self.span,
    fn,
  );

export function indexParts(read: Index, fn: Fn): Child[] {
  const { base, idx } = read;
  const object =
    isPlace(base) && !isReference(base.type)
      ? { expr: base, place: true }
      : objectBefore(base, [idx], fn, () => refuseReplacedRead(read, fn));
  return [object, { expr: idx }];
}

export function readsAnOldObject(e: Expr, fn: Fn): boolean {
  if (e.op === 'member') return readsAnOldObject(e.base, fn);
  if (e.op !== 'index') return false;
  if (isReference(e.base.type) && runsAny([e.idx], fn)) {
    const fate = fn.objects.fateOf(e.base, [e.idx], fn.self, waitingStatements(fn));
    if (fate.endsWith('replaced')) return true;
  }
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
  if (fateIn(read === undefined ? loop.body : again) === 'changed and replaced') {
    refuse(
      'This loop walks a list, and its body may write into the list and also put another one in ' +
        'its place. TypeScript walks the list from before, with what was written into it, which ' +
        'is not supported yet. To walk the new list, loop over the indexes.',
      loop.span,
      fn,
    );
    return loop;
  }
  runMoved(pendingIn(list, fn), out, fn);
  return withReadsOf(bind(list, out, fn), loop);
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
