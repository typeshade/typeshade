import type { BuiltIf } from '../../../core/passes/uniformity/types.js';
import type { SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { holdsHandle } from '../../../core/passes/caller-memory.js';
import { isAtomicIntrinsic } from '../../../core/intrinsics.js';
import {
  callWrites,
  DISCARD_EFFECT,
  HOST_STATE,
  sharedBySync,
  type FnWrites,
} from '../../../core/passes/effects.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { absentOfReceiver, isLateDefault } from './moved.js';
import { isSeenOutside } from './seen-outside.js';
import { mayWriteAnything } from './unknown-effects.js';
import type { Moved } from './pending.js';
import type { ObjectWrites } from './object-writes.js';

export type Call = Extract<Expr, { op: 'call' }>;

export interface Fn {
  readonly self: FuncDecl;
  readonly writes: FnWrites;
  readonly unknown: ReadonlySet<string>;
  readonly seen: ReadonlySet<string>;
  readonly byName: ReadonlyMap<string, FuncDecl>;
  readonly holders: ReadonlySet<string>;
  readonly locals: ReadonlySet<string>;
  readonly handleVariables: ReadonlySet<string>;
  readonly taken: Set<string>;
  next: number;
  readonly sourceFile: SourceFile;
  readonly diagnostics: TsCompilerDiagnostic[];
  readonly callCache: WeakMap<Call, ReadonlySet<string>>;
  readonly writeCache: WeakMap<Expr, boolean>;
  readonly effectCache: WeakMap<Expr, boolean>;
  readonly built: Map<Stmt, BuiltIf>;
  done: WeakMap<Stmt[], Map<Expr, Expr>>;
  readonly objects: ObjectWrites;
  readonly pending: Map<string, Moved>;
  readonly runStatement: (s: Stmt, out: Stmt[]) => void;
}

export const NONE: ReadonlySet<string> = new Set();

export const ANYTHING = '<anything>';

export function writesOf(x: Call, fn: Fn): ReadonlySet<string> {
  let w = fn.callCache.get(x);
  if (w === undefined) {
    const unknown = fn.unknown.has(x.fn) || mayWriteAnything(x, fn.byName);
    w = new Set([
      ...callWrites(x, fn.writes),
      ...(fn.byName.has(x.fn) ? sharedBySync(x, fn.writes) : []),
      ...(unknown ? [ANYTHING] : []),
      ...(fn.seen.has(x.fn) && holdsHandle(x.type, fn.holders) ? [HOST_STATE] : []),
    ]);
    fn.callCache.set(x, w);
  }
  return w;
}

const isSeen = (x: Call, fn: Fn): boolean => isSeenOutside(x) || fn.seen.has(x.fn);

export const hasOwnEffect = (x: Call, fn: Fn): boolean => writesOf(x, fn).size > 0 || isSeen(x, fn);

function holdsACall(e: Expr, known: WeakMap<Expr, boolean>, isOne: (x: Call) => boolean): boolean {
  let hit = known.get(e);
  if (hit === undefined) {
    hit = false;
    eachExpr(e, (x) => {
      if (!hit && x.op === 'call' && isOne(x)) hit = true;
    });
    known.set(e, hit);
  }
  return hit;
}

export const hasWrite = (e: Expr, fn: Fn): boolean =>
  holdsACall(e, fn.writeCache, (x) => writesOf(x, fn).size > 0);

export const hasEffect = (e: Expr, fn: Fn): boolean =>
  holdsACall(e, fn.effectCache, (x) => hasOwnEffect(x, fn));

export function ordersAnEffect(e: Expr, fn: Fn): boolean {
  if (!hasEffect(e, fn)) return false;
  let found = false;
  eachExpr(e, (x) => {
    found ||= (absentOfReceiver(x) !== undefined || isLateDefault(x)) && hasEffect(x, fn);
  });
  return found;
}

const isOutOfOrder = (e: Expr, fn: Fn): boolean => hasWrite(e, fn) || ordersAnEffect(e, fn);

export const namesAStore = (names: ReadonlySet<string>): boolean =>
  [...names].some((n) => n !== DISCARD_EFFECT);

export const stores = (e: Expr, fn: Fn): boolean => namesAStore(writesIn(e, fn));

export function writesIn(e: Expr, fn: Fn): ReadonlySet<string> {
  const out = new Set<string>();
  eachExpr(e, (x) => {
    if (x.op !== 'call') return;
    for (const n of writesOf(x, fn)) out.add(n);
    for (const n of sharedBySync(x, fn.writes)) out.add(n);
  });
  return out;
}

export function effectsIn(e: Expr, fn: Fn): ReadonlySet<string> {
  const writes = writesIn(e, fn);
  return runsSeenCode(e, fn) ? new Set([...writes, HOST_STATE]) : writes;
}

export function writesOfUnseen(e: Expr, fn: Fn): ReadonlySet<string> {
  const out = new Set<string>();
  eachExpr(e, (x) => {
    if (x.op !== 'call') return;
    for (const n of sharedBySync(x, fn.writes)) out.add(n);
    if (writesOf(x, fn).has(ANYTHING)) out.add(ANYTHING);
  });
  return out;
}

export function runsSeenCode(e: Expr, fn: Fn): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (x.op === 'call' && isSeen(x, fn)) found = true;
  });
  return found;
}

export function stmtWriteNames(s: Stmt, fn: Fn): ReadonlySet<string> {
  const out = new Set<string>();
  eachStmtExpr(s, (e) => {
    for (const n of effectsIn(e, fn)) out.add(n);
  });
  return out;
}

function holdsAn(s: Stmt, isOne: (e: Expr) => boolean): boolean {
  const inside = (b: Stmt): boolean => holdsAn(b, isOne);
  switch (s.s) {
    case 'let':
      return isOne(s.expr);
    case 'var':
      return s.init !== undefined && isOne(s.init);
    case 'assign':
    case 'assignOp':
      return isOne(s.target) || isOne(s.expr);
    case 'call':
      return isOne(s.expr);
    case 'return':
      return s.expr !== undefined && isOne(s.expr);
    case 'if':
      return (
        s.arms.some((a) => isOne(a.cond) || a.body.some(inside)) ||
        (s.elseBody?.some(inside) ?? false)
      );
    case 'for':
      return inside(s.init) || isOne(s.cond) || inside(s.update) || s.body.some(inside);
    case 'switch':
      return (
        isOne(s.scrut) ||
        s.cases.some((c) => c.body.some(inside)) ||
        (s.defaultBody?.some(inside) ?? false)
      );
    default:
      return false;
  }
}

export const runsOutOfOrder = (s: Stmt, fn: Fn): boolean => holdsAn(s, (e) => isOutOfOrder(e, fn));

export const stmtHasEffect = (s: Stmt, fn: Fn): boolean => holdsAn(s, (e) => hasEffect(e, fn));

const ordersBeyondLocals = (x: Call, fn: Fn): boolean =>
  fn.byName.has(x.fn) || sharedBySync(x, fn.writes).length > 0;

export function readsAny(e: Expr, written: ReadonlySet<string>, fn: Fn): boolean {
  if (written.size === 0 || e.type.kind === 'void') return false;
  if (isHandle(e.type) && 'name' in e) return fn.handleVariables.has(e.name) && written.has(e.name);
  const anything = written.has(ANYTHING);
  const isSeenLater = written.has(HOST_STATE);
  const beyondLocals = [...written].some(
    (n) => n !== DISCARD_EFFECT && n !== HOST_STATE && !fn.locals.has(n),
  );
  let hit = false;
  eachExpr(e, (x) => {
    if (hit) return;
    if (
      (x.op === 'varref' || x.op === 'param' || x.op === 'constref' || x.op === 'externref') &&
      (anything || written.has(x.name))
    ) {
      hit = true;
    } else if (x.op === 'call') {
      hit = (beyondLocals && ordersBeyondLocals(x, fn)) || (isSeenLater && isSeen(x, fn));
    }
  });
  return hit;
}

export function isHandle(t: ShaderType): boolean {
  return (
    t.kind === 'texture' ||
    t.kind === 'storage-texture' ||
    t.kind === 'depth-texture' ||
    t.kind === 'sampler' ||
    t.kind === 'sampler-comparison' ||
    t.kind === 'void'
  );
}

export function isPlace(e: Expr): boolean {
  if (e.op === 'varref' || e.op === 'param') return true;
  if (e.op === 'member' || e.op === 'index') return isPlace(e.base);
  return false;
}

export function placeArg(x: Call, i: number, fn: Fn): boolean {
  const arg = x.args[i];
  if (arg === undefined || !isPlace(arg)) return false;
  if (x.declRef !== undefined) return fn.byName.get(x.fn)?.params[i]?.mode === 'inout';
  return i === 0 && isAtomicIntrinsic(x.fn);
}
