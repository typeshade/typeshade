import type { Expr, ModuleDecl, Stmt } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { externVarsOf, hostNames, isHostCall } from '../../ir/host-functions.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../ir/visit.js';
import { isAtomicIntrinsic, SUBGROUP_INTRINSICS } from '../../intrinsics.js';
import { isConsoleCall } from '../../ir/console-calls.js';
import { isBuiltinCall } from '../../builtin-ids.js';
import { argAccess } from '../access.js';
import {
  changesSomething,
  fnEffectsOf,
  EFFECTFUL_INTRINSICS,
  SYNC_WRITE,
  fnReads,
  fnWrites,
} from '../effects.js';
import { writesHostState } from '../host-calls.js';
import { Refusal, refuse, type DerivativeRewriteReason } from './refusal.js';
import type { Call, ModuleFacts, Needs } from './types.js';
import { blocksOf, walkExprs } from './walk.js';
import { rootName } from './site.js';

export function factsOf(m: ModuleDecl, unlikeSlots: ReadonlySet<Expr>): ModuleFacts {
  const writes = fnWrites(m);
  const externs = new Set(externVarsOf(m).map((x) => x.name));
  const written = new Set<string>();
  for (const f of m.funcs)
    for (const n of fnEffectsOf(f.name, writes).outside)
      if (n !== SYNC_WRITE && !externs.has(n)) written.add(n);
  return {
    m,
    byName: new Map(m.funcs.map((f) => [f.name, f])),
    hosts: hostNames(m),
    memory: new Set([...m.bindings, ...(m.vars ?? [])].map((x) => x.name)),
    written,
    externs,
    pure: new Map(),
    unlikeSlots,
  };
}

const isUserCall = (facts: ModuleFacts, c: Call): boolean =>
  !isBuiltinCall(c) && (c.declRef !== undefined || facts.byName.has(c.fn));

const TEXTURE_MEASURES: ReadonlySet<string> = new Set([
  'textureDimensions',
  'textureDimensions3d',
  'textureNumLayers',
  'textureNumLayersStorage',
]);

export const isStorageTexture = (b: { readonly type: ShaderType }): boolean =>
  b.type.kind === 'storage-texture';

function checkMemory(facts: ModuleFacts, name: string): void {
  if (!facts.memory.has(name) || !facts.written.has(name)) return;
  const b = facts.m.bindings.find((x) => x.name === name);
  if (b !== undefined && b.space !== 'storage' && !isStorageTexture(b)) return;
  refuse({ kind: 'memory', name });
}

function loadsTexture(facts: ModuleFacts, c: Call, at: number): boolean {
  if (!isUserCall(facts, c)) return !TEXTURE_MEASURES.has(c.fn);
  const callee = facts.byName.get(c.fn);
  const param = callee?.params[at];
  if (callee === undefined || param === undefined) return true;
  let loads = false;
  walkExprs(callee.body, (e) => {
    if (e.op !== 'call' || loads) return;
    loads = e.args.some((a, i) => rootName(a) === param.name && loadsTexture(facts, e, i));
  });
  return loads;
}

function checkPureCall(facts: ModuleFacts, name: string): void {
  const known = facts.pure.get(name);
  if (known === null) return;
  if (known !== undefined) refuse(known);
  const f = facts.byName.get(name);
  let reason: DerivativeRewriteReason | null = null;
  facts.pure.set(name, { kind: 'other' });
  try {
    if (f === undefined || f.params.some((p) => p.mode === 'inout')) refuse({ kind: 'other' });
    if (changesSomething(name, fnWrites(facts.m))) refuse({ kind: 'other' });
    const textures = new Set(facts.m.bindings.filter(isStorageTexture).map((b) => b.name));
    for (const r of fnReads(facts.m).get(name) ?? []) if (!textures.has(r)) checkMemory(facts, r);
    const stmt = (s: Stmt): void => {
      if (s.s === 'discard' || s.s === 'raw' || s.s === 'placeholder') refuse({ kind: 'other' });
      if (s.s === 'for' && s.counted?.trips === undefined) refuse({ kind: 'loop-trips' });
      for (const b of blocksOf(s)) b.forEach(stmt);
      if (s.s === 'for') {
        stmt(s.init);
        stmt(s.update);
      }
    };
    f!.body.forEach(stmt);
    walkExprs(f!.body, (e) => {
      if (e.op !== 'call') return;
      if (isHostCall(e, facts.hosts)) refuse({ kind: 'other' });
      if (isUserCall(facts, e)) checkPureCall(facts, e.fn);
      else checkIntrinsic(e);
      e.args.forEach((a, i) => {
        const root = isStorageTexture(a) ? rootName(a) : undefined;
        if (root !== undefined && loadsTexture(facts, e, i)) checkMemory(facts, root);
      });
    });
  } catch (e) {
    if (!(e instanceof Refusal)) throw e;
    reason = e.reason;
  }
  facts.pure.set(name, reason);
  if (reason !== null) refuse(reason);
}

function checkIntrinsic(c: Call): void {
  const { fn } = c;
  if (isConsoleCall(c)) refuse({ kind: 'log' });
  if (isAtomicIntrinsic(fn)) refuse({ kind: 'atomic' });
  if (SUBGROUP_INTRINSICS.has(fn)) refuse({ kind: 'subgroup' });
  if (EFFECTFUL_INTRINSICS.has(fn)) refuse({ kind: 'other' });
}

export function localWrites(facts: ModuleFacts, stmts: readonly Stmt[]): Set<string> {
  const out = new Set<string>();
  const stmt = (s: Stmt): void => {
    if (s.s === 'let' || s.s === 'var') out.add(s.name);
    if (s.s === 'assign' || s.s === 'assignOp') {
      const r = rootName(s.target);
      if (r !== undefined) out.add(r);
    }
    if (s.s === 'for') {
      stmt(s.init);
      stmt(s.update);
    }
    for (const b of blocksOf(s)) b.forEach(stmt);
  };
  stmts.forEach(stmt);
  walkExprs(stmts, (e) => addCallWrites(facts, e, out));
  return out;
}

function addCallWrites(facts: ModuleFacts, e: Expr, out: Set<string>): void {
  if (e.op !== 'call' || !isUserCall(facts, e)) return;
  facts.byName.get(e.fn)?.params.forEach((p, i) => {
    if (p.mode !== 'inout') return;
    const r = e.args[i] && rootName(e.args[i]);
    if (r !== undefined) out.add(r);
  });
}

export function headerWrites(facts: ModuleFacts, s: Stmt): Set<string> {
  const out = new Set<string>();
  const inExpr = (e: Expr): void => eachExpr(e, (x) => addCallWrites(facts, x, out));
  eachStmtExpr(s, inExpr, () => {});
  return out;
}

export function assignedWithoutDeclaration(stmts: readonly Stmt[]): Map<string, ShaderType> {
  const declared = new Set<string>();
  const assigned = new Map<string, ShaderType>();
  const stmt = (s: Stmt): void => {
    if (s.s === 'let' || s.s === 'var') declared.add(s.name);
    if (s.s === 'assign' && s.target.op === 'varref') assigned.set(s.target.name, s.target.type);
    if (s.s === 'for') {
      stmt(s.init);
      stmt(s.update);
    }
    for (const b of blocksOf(s)) b.forEach(stmt);
  };
  stmts.forEach(stmt);
  for (const name of declared) assigned.delete(name);
  return assigned;
}

function refuseAHostWrite(needs: Needs, name: string): void {
  if (needs.crossesHostCall) refuse({ kind: 'host-write', name });
}

export function hostCallIn(
  facts: ModuleFacts,
  stmts: readonly Stmt[],
  headers: readonly Stmt[],
  moved: Expr | undefined,
): boolean {
  if (facts.hosts.size === 0) return false;
  const writes = fnWrites(facts.m);
  let found = false;
  const see = (e: Expr): void => {
    if (e.op === 'call' && e !== moved && writesHostState(e.fn, writes)) found = true;
  };
  walkExprs(stmts, see);
  for (const s of headers)
    eachStmtExpr(
      s,
      (e) => eachExpr(e, see),
      () => {},
    );
  return found;
}

export function addTextureRead(
  facts: ModuleFacts,
  texture: Expr,
  loads: boolean,
  needs: Needs,
): void {
  const name = rootName(texture);
  if (name === undefined) return refuse({ kind: 'other' });
  if (texture.op === 'param') {
    needs.params.add(name);
    if (loads) needs.loadedTextures.add(name);
  } else if (loads) checkMemory(facts, name);
}

export const readsOwnChoice = (facts: ModuleFacts, tag: Expr): boolean =>
  tag.op === 'member' && facts.unlikeSlots.has(tag);

const readsSlot = (facts: ModuleFacts, x: Expr): boolean =>
  x.op === 'member' && x.field !== 'tag' && facts.unlikeSlots.has(x);

export function addReads(facts: ModuleFacts, e: Expr, needs: Needs): void {
  const visit = (x: Expr): void => {
    if (!needs.followsChoice && readsSlot(facts, x)) refuse({ kind: 'capture' });
    switch (x.op) {
      case 'matchExpr': {
        visit(x.scrutinee);
        const own = readsOwnChoice(facts, x.scrutinee) ? { ...needs, followsChoice: true } : needs;
        for (const arm of [...x.cases.map(([, value]) => value), x.default])
          addReads(facts, arm, own);
        return;
      }
      case 'varref':
        if (facts.memory.has(x.name)) checkMemory(facts, x.name);
        else {
          needs.locals.add(x.name);
          needs.types.set(x.name, x.type);
        }
        return;
      case 'param':
        needs.params.add(x.name);
        return;
      case 'externref':
        refuseAHostWrite(needs, x.name);
        return;
      case 'call':
        if (isHostCall(x, facts.hosts)) refuse({ kind: 'other' });
        if (isUserCall(facts, x)) {
          checkPureCall(facts, x.fn);
          for (const r of fnReads(facts.m).get(x.fn) ?? [])
            if (facts.externs.has(r)) refuseAHostWrite(needs, r);
        } else checkIntrinsic(x);
        x.args.forEach((a, i) => {
          if (isStorageTexture(a)) {
            addTextureRead(facts, a, loadsTexture(facts, x, i), needs);
            return;
          }
          if (!isUserCall(facts, x) && argAccess(x.fn, i) === 'length') {
            const r = rootName(a);
            if (r !== undefined && !facts.memory.has(r)) needs.locals.add(r);
            return;
          }
          visit(a);
        });
        return;
      default:
        mapChildren(x, (c) => {
          visit(c);
          return c;
        });
    }
  };
  visit(e);
}
