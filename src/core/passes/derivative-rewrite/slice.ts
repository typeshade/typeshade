import { localWrites, addReads, headerWrites, hostCallIn } from './purity.js';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { mapChildren } from '../../ir/visit.js';
import { refuse } from './refusal.js';
import type { Region, ModuleFacts, Needs } from './types.js';
import { blocksOf } from './walk.js';
import { rootName, targetIndices } from './site.js';

function refuseAWriteOfANeed(facts: ModuleFacts, s: Stmt, needs: Needs): void {
  for (const n of headerWrites(facts, s)) if (needs.locals.has(n)) refuse({ kind: 'other' });
}

const leavesTheSwitch = (s: Stmt): boolean =>
  s.s === 'break' ||
  (s.s === 'if' &&
    (s.arms.some((a) => a.body.some(leavesTheSwitch)) || !!s.elseBody?.some(leavesTheSwitch)));

function keepsAStatementPastABreak(
  facts: ModuleFacts,
  body: readonly Stmt[],
  after: ReadonlySet<string>,
  needs: Needs,
): boolean {
  const local: Needs = { ...needs, locals: new Set(after) };
  let keptLater = false;
  for (const s of [...body].reverse()) {
    if (leavesTheSwitch(s)) {
      if (keptLater) return true;
      const inner = s.s === 'if' ? [...s.arms.map((a) => a.body), s.elseBody ?? []] : [];
      if (inner.some((b) => keepsAStatementPastABreak(facts, b, local.locals, needs))) return true;
    }
    if (sliceStmt(facts, s, local) !== undefined) keptLater = true;
  }
  return false;
}

function sliceStmt(facts: ModuleFacts, s: Stmt, needs: Needs): Stmt | undefined {
  refuseAWriteOfANeed(facts, s, needs);
  switch (s.s) {
    case 'let':
    case 'var': {
      if (!needs.locals.has(s.name)) return undefined;
      needs.locals.delete(s.name);
      const init = s.s === 'let' ? s.expr : s.init;
      if (init !== undefined) addReads(facts, init, needs);
      return s;
    }
    case 'assign':
    case 'assignOp': {
      const root = rootName(s.target);
      if (root === undefined || !needs.locals.has(root)) return undefined;
      if (s.target.op === 'param') refuse({ kind: 'other' });
      const whole = s.s === 'assign' && s.target.op === 'varref';
      if (whole) needs.locals.delete(root);
      addReads(facts, s.expr, needs);
      for (const i of targetIndices(s.target)) addReads(facts, i, needs);
      return s;
    }
    case 'call':
      return undefined;
    case 'if': {
      const after = new Set(needs.locals);
      let union = new Set<string>();
      let kept = false;
      const arms = s.arms.map((a) => {
        const local: Needs = { ...needs, locals: new Set(after) };
        const body = sliceBlock(facts, a.body, local);
        if (body.length > 0) kept = true;
        union = new Set([...union, ...local.locals]);
        return { cond: a.cond, body };
      });
      let elseBody: Stmt[] | undefined;
      if (s.elseBody) {
        const local: Needs = { ...needs, locals: new Set(after) };
        elseBody = sliceBlock(facts, s.elseBody, local);
        if (elseBody.length > 0) kept = true;
        union = new Set([...union, ...local.locals]);
      } else union = new Set([...union, ...after]);
      if (!kept) return undefined;
      needs.locals.clear();
      for (const n of union) needs.locals.add(n);
      for (const a of s.arms) addReads(facts, a.cond, needs);
      return { ...s, arms, ...(elseBody === undefined ? {} : { elseBody }) };
    }
    case 'switch': {
      const after = new Set(needs.locals);
      let union = new Set<string>();
      let kept = false;
      const cases = s.cases.map((c) => {
        const local: Needs = { ...needs, locals: new Set(after) };
        const body = sliceBlock(facts, c.body, local);
        if (body.length > 0) kept = true;
        union = new Set([...union, ...local.locals]);
        return { values: c.values, body };
      });
      let defaultBody: Stmt[] | undefined;
      if (s.defaultBody) {
        const local: Needs = { ...needs, locals: new Set(after) };
        defaultBody = sliceBlock(facts, s.defaultBody, local);
        if (defaultBody.length > 0) kept = true;
        union = new Set([...union, ...local.locals]);
      } else union = new Set([...union, ...after]);
      if (!kept) return undefined;
      if (
        [...s.cases.map((c) => c.body), s.defaultBody ?? []].some((b) =>
          keepsAStatementPastABreak(facts, b, after, needs),
        )
      )
        refuse({ kind: 'other' });
      needs.locals.clear();
      for (const n of union) needs.locals.add(n);
      addReads(facts, s.scrut, needs);
      return { ...s, cases, ...(defaultBody === undefined ? {} : { defaultBody }) };
    }
    case 'for': {
      const writes = localWrites(facts, [s]);
      if (![...needs.locals].some((n) => writes.has(n))) return undefined;
      if (s.counted?.trips === undefined || hasJump(s.body)) refuse({ kind: 'loop-trips' });
      const counter = s.init.s === 'var' || s.init.s === 'let' ? s.init.name : undefined;
      let atEnd = new Set([...needs.locals, ...(counter === undefined ? [] : [counter])]);
      let body: Stmt[] = [];
      for (let i = 0; i < 64; i++) {
        const local: Needs = { ...needs, locals: new Set(atEnd) };
        body = sliceBlock(facts, s.body, local);
        addReads(facts, s.cond, local);
        if (s.update.s === 'assign' || s.update.s === 'assignOp') {
          addReads(facts, s.update.expr, local);
        }
        const next = new Set([...atEnd, ...local.locals]);
        if (next.size === atEnd.size) break;
        atEnd = next;
      }
      needs.locals.clear();
      for (const n of atEnd) needs.locals.add(n);
      if (counter !== undefined) needs.locals.delete(counter);
      if (s.init.s === 'var' && s.init.init !== undefined) addReads(facts, s.init.init, needs);
      if (s.init.s === 'let') addReads(facts, s.init.expr, needs);
      return { ...s, body };
    }
    case 'raw':
    case 'placeholder':
      return refuse({ kind: 'other' });
    default:
      return undefined;
  }
}

function hasJump(stmts: readonly Stmt[]): boolean {
  return stmts.some(
    (s) =>
      s.s === 'break' ||
      s.s === 'continue' ||
      s.s === 'return' ||
      s.s === 'discard' ||
      blocksOf(s).some(hasJump),
  );
}

export function crossingOf(
  facts: ModuleFacts,
  region: Region,
  moved: Expr | undefined,
): (at: number, seeded: boolean) => boolean {
  return (at, seeded) => {
    const before = (x: number): boolean => (seeded ? x <= at : x < at);
    const loops = region.loops.filter((l) => before(l.at)).map((l) => l.loop);
    const headers = region.owners.filter((o) => before(o.at)).map((o) => o.stmt);
    return (
      hostCallIn(facts, loops, [], undefined) ||
      hostCallIn(facts, region.items.slice(0, at), headers, moved)
    );
  };
}

function sliceBlock(facts: ModuleFacts, stmts: readonly Stmt[], needs: Needs): Stmt[] {
  const out: Stmt[] = [];
  for (let i = stmts.length - 1; i >= 0; i--) {
    const kept = sliceStmt(facts, stmts[i]!, needs);
    if (kept !== undefined) out.unshift(kept);
  }
  return out;
}

export function sliceRegion(
  facts: ModuleFacts,
  region: Region,
  seeds: readonly { at: number; add: (needs: Needs) => void }[],
  crosses: (at: number, seeded: boolean) => boolean,
): { kept: Map<number, Stmt>; needs: Needs } {
  const needs: Needs = {
    locals: new Set(),
    types: new Map(),
    params: new Set(),
    loadedTextures: new Set(),
    crossesHostCall: false,
  };
  const kept = new Map<number, Stmt>();
  for (let p = region.items.length; p >= 0; p--) {
    needs.crossesHostCall = crosses(p, true);
    for (const s of seeds) if (s.at === p) s.add(needs);
    for (const o of region.owners) if (o.at === p) refuseAWriteOfANeed(facts, o.stmt, needs);
    for (const l of region.loops) {
      if (l.at !== p) continue;
      const writes = localWrites(facts, [l.loop]);
      if ([...needs.locals].some((n) => writes.has(n))) refuse({ kind: 'loop-variant' });
    }
    if (p === 0) break;
    needs.crossesHostCall = crosses(p, false);
    const s = sliceStmt(facts, region.items[p - 1]!, needs);
    if (s !== undefined) kept.set(p - 1, s);
  }
  return { kept, needs };
}

export class Names {
  private n = 0;
  constructor(private readonly used: Set<string>) {}
  fresh(base: string): string {
    for (;;) {
      const name = `${base}_h${this.n++}`;
      if (!this.used.has(name)) {
        this.used.add(name);
        return name;
      }
    }
  }
}

export function namesOf(m: ModuleDecl, f: FuncDecl): Set<string> {
  const used = new Set<string>([
    ...m.funcs.map((x) => x.name),
    ...m.consts.map((x) => x.name),
    ...m.bindings.map((x) => x.name),
    ...m.structs.map((x) => x.name),
    ...(m.overrides ?? []).map((x) => x.name),
    ...(m.vars ?? []).map((x) => x.name),
    ...f.params.map((p) => p.name),
  ]);
  const stmt = (s: Stmt): void => {
    if (s.s === 'let' || s.s === 'var') used.add(s.name);
    if (s.s === 'for') {
      stmt(s.init);
      stmt(s.update);
    }
    for (const b of blocksOf(s)) b.forEach(stmt);
  };
  f.body.forEach(stmt);
  return used;
}

export const duplicable = (e: Expr): boolean =>
  e.op === 'lit' ||
  e.op === 'constref' ||
  e.op === 'overrideref' ||
  e.op === 'varref' ||
  e.op === 'param' ||
  e.type.kind === 'texture' ||
  e.type.kind === 'depth-texture' ||
  e.type.kind === 'storage-texture' ||
  e.type.kind === 'sampler' ||
  e.type.kind === 'sampler-comparison';

export class Renamer {
  constructor(
    readonly locals: Map<string, Expr>,
    readonly params: ReadonlyMap<string, Expr>,
  ) {}
  expr(e: Expr): Expr {
    if (e.op === 'varref') return this.locals.get(e.name) ?? e;
    if (e.op === 'param') return this.params.get(e.name) ?? e;
    return mapChildren(e, (c) => this.expr(c));
  }
  scoped(): Renamer {
    return new Renamer(new Map(this.locals), this.params);
  }
}
