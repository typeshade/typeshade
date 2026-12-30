import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/index.js';
import { namesCallerMemory } from './caller-memory.js';
import {
  addOtherNames,
  memoryIn,
  memoryOf,
  memoryOfModule,
  type MemoryFacts,
} from './effects/shared-memory.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { ATOMIC_INTRINSICS, BARRIER_INTRINSICS, isAtomicIntrinsic } from '../intrinsics.js';
import { collectLocals } from './opt/expr-utils/statements.js';
import { externFnsOf } from '../ir/host-functions.js';
import { inheritReads } from './effects/reads.js';
import { addHostEntries, hostCallersOf, type HostCallers } from './host-calls.js';
import { recordCallsReadAnew, readsAnew } from './effects/read-anew.js';
import { callLogs, recordFunctionsThatLog } from './effects/logs.js';

export { HOST_STATE } from './host-calls.js';
export { callReadsAny, fnReads, type FnReads } from './effects/reads.js';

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

export const SYNC_INTRINSICS: ReadonlySet<string> = new Set<string>([
  ...BARRIER_INTRINSICS,
  'workgroupUniformLoad',
]);

export const SYNC_WRITE = '<workgroup sync>';

export const DISCARD_EFFECT = '<discard>';

export interface FnEffects {
  readonly outside: ReadonlySet<string>;
  readonly params: ReadonlySet<number>;
}

export type FnWrites = ReadonlyMap<string, FnEffects> & {
  readonly hostCallers: HostCallers;
};

const memo = new WeakMap<ModuleDecl, FnWrites>();

const paramsOf = new WeakMap<FnWrites, ReadonlyMap<string, FuncDecl['params']>>();

const sharedOf = new WeakMap<FnWrites, readonly string[]>();

const namedMemoryOf = new WeakMap<FnWrites, MemoryFacts>();

export const targetRoot = (e: Expr): Expr =>
  e.op === 'index' || e.op === 'member' ? targetRoot(e.base) : e;

const STORES: ReadonlySet<string> = new Set([
  'textureStore',
  'push',
  'collectionAdd',
  'collectionSet',
]);

export function storedTarget(x: Expr): Expr | undefined {
  if (x.op !== 'call' || x.declRef !== undefined) return undefined;
  return STORES.has(x.fn) || (isAtomicIntrinsic(x.fn) && x.fn !== 'atomicLoad')
    ? x.args[0]
    : undefined;
}

function nameOf(place: Expr): string | undefined {
  const root = targetRoot(place);
  return root.op === 'varref' || root.op === 'param' ? root.name : undefined;
}

export function atomicWriteRoot(x: Expr): string | undefined {
  const target = storedTarget(x);
  return target && nameOf(target);
}

interface OwnEffects {
  readonly outside: Set<string>;
  readonly params: Set<number>;
}

type Owner = Pick<WriteFacts, 'owned' | 'memory'>;

function addName(name: string, { owned, memory }: Owner, out: OwnEffects): void {
  if (owned.has(name)) return;
  const at = memory.get(name);
  if (at === undefined) out.outside.add(name);
  else out.params.add(at);
}

function addStore(place: Expr, owner: Owner, out: OwnEffects): void {
  const name = nameOf(place);
  const isOneName = name !== undefined && targetRoot(place) === place && !owner.owned.has(name);
  const memory = memoryOf(place.type);
  if (memory !== undefined && !isOneName) out.outside.add(memory.key);
  else if (name !== undefined) addName(name, owner, out);
}

function directWrites(f: FuncDecl, owner: Owner): OwnEffects {
  const out: OwnEffects = { outside: new Set(), params: new Set() };
  const walk = (body: readonly Stmt[]): void => {
    for (const s of body) {
      eachStmtExpr(
        s,
        (e) => {
          eachExpr(e, (x) => {
            const target = storedTarget(x);
            if (target !== undefined) addStore(target, owner, out);
            if (x.op === 'call' && x.declRef === undefined && SYNC_INTRINSICS.has(x.fn))
              out.outside.add(SYNC_WRITE);
          });
        },
        () => {},
      );
      if (s.s === 'assign' || s.s === 'assignOp') {
        const root = nameOf(s.target);
        if (root !== undefined) addName(root, owner, out);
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
  return out;
}

export interface WriteFacts {
  readonly direct: FnEffects;
  readonly calls: readonly (Expr & { op: 'call' })[];
  readonly owned: ReadonlySet<string>;
  readonly memory: ReadonlyMap<string, number>;
  readonly named: MemoryFacts;
}

export function writeFacts(f: FuncDecl): WriteFacts {
  const owned = new Set<string>();
  const memory = new Map<string, number>();
  for (const [at, p] of f.params.entries())
    if (namesCallerMemory(p)) memory.set(p.name, at);
    else owned.add(p.name);
  collectLocals(f.body, owned);
  const calls: (Expr & { op: 'call' })[] = [];
  for (const s of f.body)
    eachStmtExpr(s, (e) =>
      eachExpr(e, (x) => {
        if (x.op === 'call') calls.push(x);
      }),
    );
  const named = memoryIn(f, (name) => owned.has(name) || memory.has(name));
  return { direct: directWrites(f, { owned, memory }), calls, owned, memory, named };
}

export function inheritEffects(from: ModuleDecl, to: ModuleDecl): void {
  if (to === from) return;
  if (!memo.has(to)) memo.set(to, fnWrites(from));
  inheritReads(from, to);
}

const isReadWrite = (b: ModuleDecl['bindings'][number]): boolean =>
  b.access === 'read_write' ||
  (b.type.kind === 'storage-texture' && b.type.access === 'read_write');

export function fnWrites(m: ModuleDecl, factsOf = writeFacts): FnWrites {
  const hit = memo.get(m);
  if (hit !== undefined) return hit;
  const declared = new Set([...m.funcs, ...externFnsOf(m)].map((f) => f.name));
  const own = new Map<string, OwnEffects>();
  const callees = new Map<string, Set<string>>();
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const facts = new Map(m.funcs.map((f) => [f, factsOf(f)]));
  for (const f of m.funcs) {
    const { direct, calls } = facts.get(f)!;
    own.set(f.name, {
      outside: new Set(direct.outside),
      params: new Set(direct.params),
    });
    const known = calls.filter((x) => x.declRef !== undefined || declared.has(x.fn));
    callees.set(f.name, new Set(known.map((x) => x.fn)));
  }
  const outside = new Map([...own].map(([name, w]) => [name, w.outside]));
  addHostEntries(m, outside);
  for (const [name, w] of outside)
    if (!own.has(name)) own.set(name, { outside: w, params: new Set() });
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of m.funcs) {
      const w = own.get(f.name)!;
      const before = w.outside.size + w.params.size;
      const owner = facts.get(byName.get(f.name)!)!;
      for (const x of facts.get(f)!.calls)
        for (const at of own.get(x.fn)?.params ?? [])
          if (x.args[at] !== undefined) addStore(x.args[at], owner, w);
      for (const callee of callees.get(f.name)!)
        for (const name of own.get(callee)?.outside ?? []) w.outside.add(name);
      if (w.outside.size + w.params.size !== before) changed = true;
    }
  }
  const writes: FnWrites = Object.assign(new Map(own), { hostCallers: hostCallersOf(m) });
  memo.set(m, writes);
  const named = memoryOfModule(
    m.bindings,
    [...facts.values()].map((f) => f.named),
  );
  namedMemoryOf.set(writes, named);
  const bindings = { ...named, names: named.names.filter((n) => n.isBinding) };
  for (const w of own.values()) addOtherNames(w.outside, bindings);
  recordCallsReadAnew(writes, facts, EFFECTFUL_INTRINSICS);
  recordFunctionsThatLog(writes, facts);
  paramsOf.set(writes, new Map(m.funcs.map((f) => [f.name, f.params])));
  sharedOf.set(writes, [
    ...m.bindings.filter(isReadWrite).map((b) => b.name),
    ...(m.vars ?? []).filter((v) => v.space === 'workgroup').map((v) => v.name),
  ]);
  return writes;
}

const NO_MEMORY: MemoryFacts = { names: [], kinds: new Map() };

const NOTHING: FnEffects = { outside: new Set(), params: new Set() };

export const fnEffectsOf = (fn: string, writes: FnWrites): FnEffects => writes.get(fn) ?? NOTHING;

export const changesSomething = (fn: string, writes: FnWrites): boolean => {
  const { outside, params } = fnEffectsOf(fn, writes);
  return outside.size + params.size > 0;
};

export function callWrites(x: Expr & { op: 'call' }, writes: FnWrites): ReadonlySet<string> {
  const { outside, params } = fnEffectsOf(x.fn, writes);
  const out = new Set<string>(outside);
  const places = [...params].map((at) => x.args[at]);
  const { names, kinds } = namedMemoryOf.get(writes) ?? NO_MEMORY;
  const stored = new Map(kinds);
  for (const place of [...places, storedTarget(x)]) {
    const root = place && nameOf(place);
    const memory = place && memoryOf(place.type);
    if (root !== undefined) out.add(root);
    if (memory === undefined || names.some((n) => n.name === root)) continue;
    stored.set(memory.key, memory);
    out.add(memory.key);
  }
  return addOtherNames(out, { names, kinds: stored });
}

export function exprWrites(e: Expr, writes: FnWrites): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (found || x.op !== 'call') return;
    if (changesSomething(x.fn, writes) || storedTarget(x) !== undefined) found = true;
  });
  return found;
}

export function fnStores(name: string, writes: FnWrites): boolean {
  const { outside, params } = fnEffectsOf(name, writes);
  return outside.size + params.size > (outside.has(DISCARD_EFFECT) ? 1 : 0);
}

export const callHasEffect = (x: Expr & { op: 'call' }, writes: FnWrites): boolean =>
  EFFECTFUL_INTRINSICS.has(x.fn) ||
  changesSomething(x.fn, writes) ||
  readsAnew(x.fn, writes) ||
  callLogs(x, writes);

const callStores = (x: Expr & { op: 'call' }, writes: FnWrites): boolean =>
  EFFECTFUL_INTRINSICS.has(x.fn) || fnStores(x.fn, writes) || readsAnew(x.fn, writes);

const callKeepsItsPlace = (x: Expr & { op: 'call' }, writes: FnWrites): boolean =>
  callStores(x, writes) || callLogs(x, writes);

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

export const exprHasCallInOrder = (e: Expr, writes: FnWrites): boolean =>
  exprHasCall(e, writes, callKeepsItsPlace);

export const bodyHasStoringCall = (body: readonly Stmt[], writes: FnWrites): boolean =>
  bodyHasCall(body, writes, callStores);

const synchronizes = (x: Expr & { op: 'call' }, writes: FnWrites): boolean =>
  (x.declRef === undefined && SYNC_INTRINSICS.has(x.fn)) ||
  fnEffectsOf(x.fn, writes).outside.has(SYNC_WRITE);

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

function namesPassedByReference(x: Expr & { op: 'call' }, writes: FnWrites): string[] {
  const isKnown = writes.has(x.fn);
  const params = paramsOf.get(writes)?.get(x.fn) ?? x.declRef?.params ?? [];
  return params.flatMap((p, at) => {
    const arg = x.args[at];
    const taken = p.mode === 'inout' || (!isKnown && namesCallerMemory(p));
    const root = taken && arg !== undefined ? nameOf(arg) : undefined;
    return root === undefined ? [] : [root];
  });
}
