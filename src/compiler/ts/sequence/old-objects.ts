import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, mapStmtExpr } from '../../../core/ir/visit.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan } from '../diagnostic.js';
import { isReference, objectBefore, runsAny, type Child } from './arguments.js';
import { listWalkedBy } from './moved.js';
import { partsBeforeATurn, readsName } from './leaving-parts.js';
import { bind } from './names.js';
import { waitingStatements } from './pending.js';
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
  const namesElement = read === undefined;
  const again = partsBeforeATurn(loop, (last) => namesElement && readsLate(last, loop, list, fn));
  const fate = fn.objects.fateOf(list, [], fn.self, waitingStatements(fn), false, again);
  if (!fate.endsWith('replaced')) return loop;
  const [first, ...rest] = loop.body;
  if (fate === 'changed and replaced' || read === undefined || first === undefined) {
    refuse(
      'This loop walks a list, and its body may put another list or another object in its ' +
        'place. TypeScript walks the list from before, which is not supported yet here. To walk ' +
        'the new list, loop over the indexes.',
      loop.span,
      fn,
    );
    return loop;
  }
  const kept = bind(list, out, fn);
  const element = (e: Expr): Expr => (e.op === 'index' ? { ...e, base: kept } : e);
  return { ...loop, body: [mapStmtExpr(first, element), ...rest] };
}

function readsLate(leaving: readonly Stmt[], loop: For, list: Expr, fn: Fn): boolean {
  const counter = loop.init.s === 'var' ? loop.init.name : '';
  const first = leaving.findIndex((s) =>
    fn.objects.fateOf(list, [], fn.self, waitingStatements(fn), false, [s]).endsWith('replaced'),
  );
  return first >= 0 && leaving.slice(first).some((s) => readsName(s, counter));
}

function readOfElement(loop: For): Index | undefined {
  const [first] = loop.body;
  const read = first?.s === 'let' ? first.expr : first?.s === 'var' ? first.init : undefined;
  if (read?.op !== 'index' || read.idx.op !== 'varref') return undefined;
  return loop.init.s === 'var' && read.idx.name === loop.init.name ? read : undefined;
}
