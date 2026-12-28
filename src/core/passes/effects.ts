import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/index.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { ATOMIC_INTRINSICS, BARRIER_INTRINSICS, isAtomicIntrinsic } from '../intrinsics.js';
import { bodyHasRaw, collectLocals } from './opt/expr-utils/statements.js';
import { externFnsOf, externVarsOf } from '../ir/host-functions.js';

export const EFFECTFUL_INTRINSICS: ReadonlySet<string> = new Set<string>([
  ...Object.keys(ATOMIC_INTRINSICS),
  ...BARRIER_INTRINSICS,
  'workgroupUniformLoad',
  'textureStore',
  'push',
  'pushCount',
  'collectionAdd',
  'collectionSet',
  'collectionHas',
  'collectionGet',
  'collectionSize',
]);

const SYNC_INTRINSICS: ReadonlySet<string> = new Set<string>([
  ...BARRIER_INTRINSICS,
  'workgroupUniformLoad',
]);

export const SYNC_WRITE = '<workgroup sync>';

export const DISCARD_EFFECT = '<discard>';

export const HOST_STATE = '<host>';

function addHostEntries(m: ModuleDecl, table: Map<string, Set<string>>): void {
  for (const h of externFnsOf(m)) {
    const entry = table.get(h.name) ?? new Set<string>();
    table.set(h.name, entry.add(HOST_STATE));
    for (const v of externVarsOf(m)) entry.add(v.name);
  }
}

export type FnWrites = ReadonlyMap<string, ReadonlySet<string>>;

const memo = new WeakMap<ModuleDecl, FnWrites>();

const paramsOf = new WeakMap<FnWrites, ReadonlyMap<string, FuncDecl['params']>>();

const sharedOf = new WeakMap<FnWrites, readonly string[]>();

export const targetRoot = (e: Expr): Expr =>
  e.op === 'index' || e.op === 'member' ? targetRoot(e.base) : e;

export function atomicWriteRoot(x: Expr): string | undefined {
  if (x.op !== 'call' || x.declRef !== undefined) return undefined;
  if (
    x.fn === 'textureStore' ||
    x.fn === 'push' ||
    x.fn === 'collectionAdd' ||
    x.fn === 'collectionSet'
  ) {
    const target = x.args[0];
    if (target === undefined) return undefined;
    const root = targetRoot(target);
    return root.op === 'varref' || root.op === 'param' ? root.name : undefined;
  }
  if (!isAtomicIntrinsic(x.fn)) return undefined;
  if (x.fn === 'atomicLoad' || x.args[0] === undefined) return undefined;
  const root = targetRoot(x.args[0]);
  return root.op === 'varref' || root.op === 'param' ? root.name : undefined;
}

interface OwnWrites {
  readonly outside: Set<string>;
  readonly throughParams: Set<string>;
}

const ownWritesOf = new WeakMap<FnWrites, ReadonlyMap<string, OwnWrites>>();

function addWrite(name: string, inoutParams: ReadonlySet<string>, out: OwnWrites): void {
  (inoutParams.has(name) ? out.throughParams : out.outside).add(name);
}

const inoutParamsOf = (f: FuncDecl): ReadonlySet<string> =>
  new Set(f.params.filter((p) => p.mode === 'inout').map((p) => p.name));

function directWrites(f: FuncDecl, out: OwnWrites): void {
  const owned = new Set<string>(f.params.filter((p) => p.mode !== 'inout').map((p) => p.name));
  collectLocals(f.body, owned);
  const inoutParams = inoutParamsOf(f);
  const write = (name: string): void => {
    if (!owned.has(name)) addWrite(name, inoutParams, out);
  };
  const walk = (body: readonly Stmt[]): void => {
    for (const s of body) {
      eachStmtExpr(
        s,
        (e) => {
          eachExpr(e, (x) => {
            const root = atomicWriteRoot(x);
            if (root !== undefined) write(root);
            if (x.op === 'call' && x.declRef === undefined && SYNC_INTRINSICS.has(x.fn))
              out.outside.add(SYNC_WRITE);
          });
        },
        () => {},
      );
      if (s.s === 'assign' || s.s === 'assignOp') {
        const root = targetRoot(s.target);
        if (root.op === 'varref' || root.op === 'param') write(root.name);
      } else if (s.s === 'if') {
        for (const a of s.arms) walk(a.body);
        if (s.elseBody) walk(s.elseBody);
      } else if (s.s === 'for') {
        walk([s.init, s.update]);
        walk(s.body);
      } else if (s.s === 'switch') {
        for (const c of s.cases) walk(c.body);
        if (s.defaultBody) walk(s.defaultBody);
      } else if (s.s === 'discard') {
        out.outside.add(DISCARD_EFFECT);
      }
    }
  };
  walk(f.body);
}

export interface WriteFacts {
  readonly direct: { readonly [K in keyof OwnWrites]: ReadonlySet<string> };
  readonly calls: readonly (Expr & { op: 'call' })[];
  readonly owned: ReadonlySet<string>;
  readonly inoutParams: ReadonlySet<string>;
}

export function writeFacts(f: FuncDecl): WriteFacts {
  const direct: OwnWrites = { outside: new Set(), throughParams: new Set() };
  directWrites(f, direct);
  const calls: (Expr & { op: 'call' })[] = [];
  for (const s of f.body)
    eachStmtExpr(s, (e) =>
      eachExpr(e, (x) => {
        if (x.op === 'call') calls.push(x);
      }),
    );
  const owned = new Set<string>(f.params.filter((p) => p.mode !== 'inout').map((p) => p.name));
  collectLocals(f.body, owned);
  return { direct, calls, owned, inoutParams: inoutParamsOf(f) };
}

function rootsWrittenThrough(
  call: Expr & { op: 'call' },
  params: FuncDecl['params'],
  throughParams: ReadonlySet<string>,
): string[] {
  const roots: string[] = [];
  for (const [i, p] of params.entries()) {
    const arg = call.args[i];
    if (p.mode !== 'inout' || !throughParams.has(p.name) || arg === undefined) continue;
    const root = targetRoot(arg);
    if (root.op === 'varref' || root.op === 'param') roots.push(root.name);
  }
  return roots;
}

function calleesOf(f: FuncDecl, declared: ReadonlySet<string>, out: Set<string>): void {
  for (const s of f.body) {
    eachStmtExpr(s, (e) => {
      eachExpr(e, (x) => {
        if (x.op === 'call' && (x.declRef !== undefined || declared.has(x.fn))) out.add(x.fn);
      });
    });
  }
}

export function inheritEffects(from: ModuleDecl, to: ModuleDecl): void {
  if (to === from) return;
  if (!memo.has(to)) memo.set(to, fnWrites(from));
  const reads = readMemo.get(from);
  if (reads !== undefined && !readMemo.has(to)) readMemo.set(to, reads);
}

export type FnReads = ReadonlyMap<string, ReadonlySet<string>>;

const readMemo = new WeakMap<ModuleDecl, FnReads>();

export function fnReads(m: ModuleDecl): FnReads {
  const hit = readMemo.get(m);
  if (hit !== undefined) return hit;
  const declared = new Set([...m.funcs, ...externFnsOf(m)].map((f) => f.name));
  const opaque = [
    ...m.bindings.map((b) => b.name),
    ...(m.vars ?? []).map((v) => v.name),
    ...(m.externs ?? []).map((v) => v.name),
  ];
  const reads = new Map<string, Set<string>>();
  const callees = new Map<string, Set<string>>();
  for (const f of m.funcs) {
    const owned = new Set<string>(f.params.map((p) => p.name));
    collectLocals(f.body, owned);
    const r = new Set<string>();
    for (const s of f.body)
      eachStmtExpr(s, (e) =>
        eachExpr(e, (x) => {
          if (
            (x.op === 'varref' || x.op === 'constref' || x.op === 'externref') &&
            !owned.has(x.name)
          )
            r.add(x.name);
        }),
      );
    if (bodyHasRaw(f.body)) for (const n of opaque) r.add(n);
    reads.set(f.name, r);
    const c = new Set<string>();
    calleesOf(f, declared, c);
    callees.set(f.name, c);
  }
  addHostEntries(m, reads);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of m.funcs) {
      const r = reads.get(f.name)!;
      const before = r.size;
      for (const callee of callees.get(f.name)!) for (const n of reads.get(callee) ?? []) r.add(n);
      if (r.size !== before) changed = true;
    }
  }
  readMemo.set(m, reads);
  return reads;
}

export function callReadsAny(
  x: Expr,
  names: ReadonlySet<string>,
  reads: FnReads | undefined,
): boolean {
  if (x.op !== 'call' || reads === undefined || names.size === 0) return false;
  const r = reads.get(x.fn);
  if (r === undefined) return false;
  for (const n of r) if (names.has(n)) return true;
  return false;
}

const isReadWrite = (b: ModuleDecl['bindings'][number]): boolean =>
  b.access === 'read_write' ||
  (b.type.kind === 'storage-texture' && b.type.access === 'read_write');

export function fnWrites(m: ModuleDecl, factsOf = writeFacts): FnWrites {
  const hit = memo.get(m);
  if (hit !== undefined) return hit;
  const declared = new Set([...m.funcs, ...externFnsOf(m)].map((f) => f.name));
  const own = new Map<string, OwnWrites>();
  const callees = new Map<string, Set<string>>();
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const facts = new Map(m.funcs.map((f) => [f, factsOf(f)]));
  for (const f of m.funcs) {
    const { direct, calls } = facts.get(f)!;
    own.set(f.name, {
      outside: new Set(direct.outside),
      throughParams: new Set(direct.throughParams),
    });
    const known = calls.filter((x) => x.declRef !== undefined || declared.has(x.fn));
    callees.set(f.name, new Set(known.map((x) => x.fn)));
  }
  const outside = new Map([...own].map(([name, w]) => [name, w.outside]));
  addHostEntries(m, outside);
  for (const [name, w] of outside)
    if (!own.has(name)) own.set(name, { outside: w, throughParams: new Set() });
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of m.funcs) {
      const w = own.get(f.name)!;
      const before = w.outside.size + w.throughParams.size;
      const { calls, inoutParams } = facts.get(f)!;
      const { owned } = facts.get(byName.get(f.name)!)!;
      for (const x of calls) {
        const callee = byName.get(x.fn);
        if (callee === undefined) continue;
        for (const name of rootsWrittenThrough(x, callee.params, own.get(x.fn)!.throughParams))
          if (!owned.has(name)) addWrite(name, inoutParams, w);
      }
      for (const callee of callees.get(f.name)!)
        for (const name of own.get(callee)?.outside ?? []) w.outside.add(name);
      if (w.outside.size + w.throughParams.size !== before) changed = true;
    }
  }
  const writes = new Map(
    [...own].map(([name, w]) => [name, new Set([...w.throughParams, ...w.outside])]),
  );
  memo.set(m, writes);
  ownWritesOf.set(writes, own);
  paramsOf.set(writes, new Map(m.funcs.map((f) => [f.name, f.params])));
  sharedOf.set(writes, [
    ...m.bindings.filter(isReadWrite).map((b) => b.name),
    ...(m.vars ?? []).filter((v) => v.space === 'workgroup').map((v) => v.name),
  ]);
  return writes;
}

export const writesOutside = (fn: string, writes: FnWrites): ReadonlySet<string> =>
  ownWritesOf.get(writes)?.get(fn)?.outside ?? new Set();

export const writesThroughParams = (fn: string, writes: FnWrites): ReadonlySet<string> =>
  ownWritesOf.get(writes)?.get(fn)?.throughParams ?? new Set();

export function callWrites(x: Expr & { op: 'call' }, writes: FnWrites): ReadonlySet<string> {
  const out = new Set<string>(writesOutside(x.fn, writes));
  const params = paramsOf.get(writes)?.get(x.fn) ?? [];
  for (const root of rootsWrittenThrough(x, params, writesThroughParams(x.fn, writes)))
    out.add(root);
  const root = atomicWriteRoot(x);
  if (root !== undefined) out.add(root);
  return out;
}

export function exprWrites(e: Expr, writes: FnWrites): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (found || x.op !== 'call') return;
    if ((writes.get(x.fn)?.size ?? 0) > 0 || atomicWriteRoot(x) !== undefined) found = true;
  });
  return found;
}

export function fnStores(name: string, writes: FnWrites): boolean {
  const written = writes.get(name);
  return written !== undefined && written.size > (written.has(DISCARD_EFFECT) ? 1 : 0);
}

export const callHasEffect = (x: Expr & { op: 'call' }, writes: FnWrites): boolean =>
  EFFECTFUL_INTRINSICS.has(x.fn) || (writes.get(x.fn)?.size ?? 0) > 0;

const callStores = (x: Expr & { op: 'call' }, writes: FnWrites): boolean =>
  EFFECTFUL_INTRINSICS.has(x.fn) || fnStores(x.fn, writes);

type CallTest = (x: Expr & { op: 'call' }, writes: FnWrites) => boolean;

function exprHasCall(e: Expr, writes: FnWrites, test: CallTest): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (!found && x.op === 'call' && test(x, writes)) found = true;
  });
  return found;
}

function bodyHasCall(body: readonly Stmt[], writes: FnWrites, test: CallTest): boolean {
  let found = false;
  const walk = (s: Stmt): void => {
    if (found) return;
    eachStmtExpr(
      s,
      (e) => {
        if (!found && exprHasCall(e, writes, test)) found = true;
      },
      walk,
    );
  };
  for (const s of body) walk(s);
  return found;
}

export const exprHasEffect = (e: Expr, writes: FnWrites): boolean =>
  exprHasCall(e, writes, callHasEffect);

export const bodyHasEffectfulCall = (body: readonly Stmt[], writes: FnWrites): boolean =>
  bodyHasCall(body, writes, callHasEffect);

export const exprHasStoringCall = (e: Expr, writes: FnWrites): boolean =>
  exprHasCall(e, writes, callStores);

export const bodyHasStoringCall = (body: readonly Stmt[], writes: FnWrites): boolean =>
  bodyHasCall(body, writes, callStores);

const synchronizes = (x: Expr & { op: 'call' }, writes: FnWrites): boolean =>
  (x.declRef === undefined && SYNC_INTRINSICS.has(x.fn)) ||
  writes.get(x.fn)?.has(SYNC_WRITE) === true;

export const sharedBySync = (x: Expr & { op: 'call' }, writes: FnWrites): readonly string[] =>
  synchronizes(x, writes) ? (sharedOf.get(writes) ?? []) : [];

export function calleeWritesOf(s: Stmt, writes: FnWrites, out: Set<string>): void {
  eachStmtExpr(
    s,
    (e) => {
      eachExpr(e, (x) => {
        if (x.op !== 'call') return;
        for (const name of callWrites(x, writes)) if (name !== DISCARD_EFFECT) out.add(name);
        for (const name of namesPassedByReference(x, writes)) out.add(name);
        for (const name of sharedBySync(x, writes)) out.add(name);
      });
    },
    () => {},
  );
}

export function hostWrites(m: ModuleDecl): FnWrites | undefined {
  return externFnsOf(m).length === 0 ? undefined : fnWrites(m);
}

export function hostCallCount(e: Expr, writes: FnWrites): number {
  let n = 0;
  eachExpr(e, (x) => {
    if (x.op === 'call' && writes.get(x.fn)?.has(HOST_STATE) === true) n++;
  });
  return n;
}

export const reachesHost = (name: string, writes: FnWrites | undefined): boolean =>
  writes?.get(name)?.has(HOST_STATE) === true;

function namesPassedByReference(x: Expr & { op: 'call' }, writes: FnWrites): string[] {
  const params = paramsOf.get(writes)?.get(x.fn) ?? x.declRef?.params ?? [];
  return params.flatMap((p, at) => {
    const arg = x.args[at];
    const root = p.mode === 'inout' && arg !== undefined ? targetRoot(arg) : undefined;
    return root?.op === 'varref' || root?.op === 'param' ? [root.name] : [];
  });
}
