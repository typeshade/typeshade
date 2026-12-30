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

export function hasWrite(e: Expr, fn: Fn): boolean {
  let hit = fn.writeCache.get(e);
  if (hit === undefined) {
    hit = false;
    eachExpr(e, (x) => {
      if (!hit && x.op === 'call' && writesOf(x, fn).size > 0) hit = true;
    });
    fn.writeCache.set(e, hit);
  }
  return hit;
}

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
    if (x.op === 'call' && (isSeenOutside(x) || fn.seen.has(x.fn))) found = true;
  });
  return found;
}

export function stmtWriteNames(s: Stmt, fn: Fn): ReadonlySet<string> {
  const out = new Set<string>();
  eachStmtExpr(s, (e) => {
    for (const n of writesIn(e, fn)) out.add(n);
    if (runsSeenCode(e, fn)) out.add(HOST_STATE);
  });
  return out;
}

export function stmtWrites(s: Stmt, fn: Fn): boolean {
  switch (s.s) {
    case 'let':
      return hasWrite(s.expr, fn);
    case 'var':
      return s.init !== undefined && hasWrite(s.init, fn);
    case 'assign':
    case 'assignOp':
      return hasWrite(s.target, fn) || hasWrite(s.expr, fn);
    case 'call':
      return hasWrite(s.expr, fn);
    case 'return':
      return s.expr !== undefined && hasWrite(s.expr, fn);
    case 'if':
      return (
        s.arms.some((a) => hasWrite(a.cond, fn) || a.body.some((b) => stmtWrites(b, fn))) ||
        (s.elseBody?.some((b) => stmtWrites(b, fn)) ?? false)
      );
    case 'for':
      return (
        stmtWrites(s.init, fn) ||
        hasWrite(s.cond, fn) ||
        stmtWrites(s.update, fn) ||
        s.body.some((b) => stmtWrites(b, fn))
      );
    case 'switch':
      return (
        hasWrite(s.scrut, fn) ||
        s.cases.some((c) => c.body.some((b) => stmtWrites(b, fn))) ||
        (s.defaultBody?.some((b) => stmtWrites(b, fn)) ?? false)
      );
    default:
      return false;
  }
}

const ordersBeyondLocals = (x: Call, fn: Fn): boolean =>
  fn.byName.has(x.fn) || sharedBySync(x, fn.writes).length > 0;

export function readsAny(e: Expr, written: ReadonlySet<string>, fn: Fn): boolean {
  if (written.size === 0 || e.type.kind === 'void') return false;
  if (isHandle(e.type) && 'name' in e) return fn.handleVariables.has(e.name) && written.has(e.name);
  const anything = written.has(ANYTHING);
  const beyondLocals = [...written].some((n) => n !== DISCARD_EFFECT && !fn.locals.has(n));
  let hit = false;
  eachExpr(e, (x) => {
    if (hit) return;
    if (
      (x.op === 'varref' || x.op === 'param' || x.op === 'constref' || x.op === 'externref') &&
      (anything || written.has(x.name))
    ) {
      hit = true;
    } else if (beyondLocals && x.op === 'call' && ordersBeyondLocals(x, fn)) {
      hit = true;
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
