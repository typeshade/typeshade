import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/index.js';
import { stageOf } from '../../ir/index.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { u32T, voidT } from '../../ir/types.js';
import { fnWrites } from '../effects.js';
import { collectMutatedRoots } from '../opt/expr-utils.js';
import { reachFrom } from '../stage-bindings.js';
import {
  FALLBACK_NAMES,
  FRAGMENT_ISSUE,
  MAX_KIND,
  MIN_KIND,
  UNBOUNDED_LOOP_ISSUE,
  siteId,
} from './names.js';
import { call, lit, ref, retypeType } from './builders.js';

export const INDEX_VAR = '_aq_e';

export interface SiteClass {
  readonly id: number;
  readonly binding: string;
  readonly element: Expr;
  readonly count: Expr;
  hasMax: boolean;
  hasMin: boolean;
}

export interface Rewritten {
  readonly funcs: readonly FuncDecl[];
  readonly classes: readonly SiteClass[];
  readonly classesOf: ReadonlyMap<string, ReadonlySet<number>>;
}

export const isSiteCall = (e: Expr): e is Extract<Expr, { op: 'call' }> =>
  e.op === 'call' && (e.fn === 'atomicStoreMax' || e.fn === 'atomicStoreMin');

interface Located {
  readonly key: string;
  readonly element: Expr;
  readonly count: Expr;
  readonly index: Expr | undefined;
  readonly binding: string;
}

function element(e: Expr): Expr {
  switch (e.op) {
    case 'varref':
      return { ...e, type: retypeType(e.type) };
    case 'member':
      return { ...e, base: element(e.base), type: retypeType(e.type) };
    case 'index':
      return { ...e, base: element(e.base), idx: ref(INDEX_VAR, u32T), type: retypeType(e.type) };
    default:
      throw new Error('unsupported location');
  }
}

function keyOf(e: Expr): string {
  switch (e.op) {
    case 'varref':
      return e.name;
    case 'member':
      return `${keyOf(e.base)}.${e.field}`;
    case 'index':
      return `${keyOf(e.base)}[]`;
    default:
      throw new Error('unsupported location');
  }
}

function locate(loc: Expr): Located | string {
  let indexes = 0;
  let at: Extract<Expr, { op: 'index' }> | undefined;
  let root: Expr = loc;
  while (root.op === 'member' || root.op === 'index') {
    if (root.op === 'index') {
      indexes++;
      at = root;
    }
    root = root.base;
  }
  if (root.op !== 'varref')
    return 'an atomic<vec2u> location that does not start at a binding is not supported yet';
  if (indexes > 1)
    return `the location of "${root.name}" indexes more than one array, which is not supported yet`;
  const base = { key: keyOf(loc), element: element(loc), binding: root.name };
  if (at === undefined) return { ...base, count: lit(1), index: undefined };
  const t = at.base.type;
  if (t.kind !== 'array') return 'an atomic<vec2u> location indexes something that is not an array';
  if (t.sizeOverride !== undefined)
    return `the array of "${root.name}" is sized by an override, which is not supported yet`;
  const count = t.size !== undefined ? lit(t.size) : call('arrayLength', u32T, [element(at.base)]);
  return { ...base, count, index: at.idx };
}

export function rewriteSites(m: ModuleDecl): Rewritten | { readonly none: string } {
  const byKey = new Map<string, SiteClass>();
  const classesOf = new Map<string, Set<number>>();
  let refusal: string | undefined;
  const rewriteBody = (fn: string, body: readonly Stmt[]): Stmt[] =>
    body.map((s): Stmt => {
      if (s.s === 'call' && isSiteCall(s.expr)) {
        const [loc, value] = s.expr.args as [Expr, Expr];
        const at = locate(loc);
        if (typeof at === 'string') {
          refusal ??= at;
          return s;
        }
        let c = byKey.get(at.key);
        if (c === undefined)
          byKey.set(
            at.key,
            (c = {
              id: byKey.size,
              binding: at.binding,
              element: at.element,
              count: at.count,
              hasMax: false,
              hasMin: false,
            }),
          );
        const kind = s.expr.fn === 'atomicStoreMax' ? MAX_KIND : MIN_KIND;
        if (kind === MAX_KIND) c.hasMax = true;
        else c.hasMin = true;
        (classesOf.get(fn) ?? classesOf.set(fn, new Set()).get(fn)!).add(c.id);
        const idx = at.index === undefined ? lit(0) : call('u32', u32T, [at.index]);
        return {
          s: 'call',
          expr: call(FALLBACK_NAMES.push, voidT, [lit(siteId(c.id, kind)), idx, value]),
          ...(s.span !== undefined ? { span: s.span } : {}),
        };
      }
      switch (s.s) {
        case 'if':
          return {
            ...s,
            arms: s.arms.map((a) => ({ cond: a.cond, body: rewriteBody(fn, a.body) })),
            ...(s.elseBody ? { elseBody: rewriteBody(fn, s.elseBody) } : {}),
          };
        case 'for':
          return { ...s, body: rewriteBody(fn, s.body) };
        case 'switch':
          return {
            ...s,
            cases: s.cases.map((c) => ({ values: c.values, body: rewriteBody(fn, c.body) })),
            ...(s.defaultBody ? { defaultBody: rewriteBody(fn, s.defaultBody) } : {}),
          };
        default:
          return s;
      }
    });
  const funcs = m.funcs.map((f) => {
    const body = rewriteBody(f.name, f.body);
    return body.some((s, i) => s !== f.body[i]) ? { ...f, body } : f;
  });
  if (refusal !== undefined) return { none: refusal };
  return { funcs, classes: [...byKey.values()], classesOf };
}

const UNBOUNDED = -1;

export function requestsOf(m: ModuleDecl): ReadonlyMap<string, number> {
  const { funcs } = m;
  const writes = fnWrites(m);
  const byName = new Map(funcs.map((f) => [f.name, f]));
  const memo = new Map<string, number>();
  const ofFn = (name: string): number => {
    const known = memo.get(name);
    if (known !== undefined) return known;
    const f = byName.get(name);
    const n = f === undefined ? 0 : ofBody(f.body);
    memo.set(name, n);
    return n;
  };
  const own = (s: Stmt): number => {
    if (s.s === 'call' && s.expr.op === 'call' && s.expr.fn === FALLBACK_NAMES.push) return 1;
    let n = 0;
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'call' && byName.has(x.fn)) {
            const k = ofFn(x.fn);
            n = n === UNBOUNDED || k === UNBOUNDED ? UNBOUNDED : n + k;
          }
        }),
      () => undefined,
    );
    return n;
  };
  const sum = (a: number, b: number): number =>
    a === UNBOUNDED || b === UNBOUNDED ? UNBOUNDED : a + b;
  const worst = (xs: number[]): number => (xs.includes(UNBOUNDED) ? UNBOUNDED : Math.max(0, ...xs));
  function ofBody(body: readonly Stmt[]): number {
    return body.reduce((n, s) => sum(n, ofStmt(s)), 0);
  }
  function ofStmt(s: Stmt): number {
    switch (s.s) {
      case 'if':
        return sum(
          own(s),
          worst([
            ...s.arms.map((a) => ofBody(a.body)),
            ...(s.elseBody ? [ofBody(s.elseBody)] : []),
          ]),
        );
      case 'switch':
        return sum(
          own(s),
          worst([
            ...s.cases.map((c) => ofBody(c.body)),
            ...(s.defaultBody ? [ofBody(s.defaultBody)] : []),
          ]),
        );
      case 'for': {
        const inner = sum(ofBody(s.body), sum(own(s), sum(ofStmt(s.init), ofStmt(s.update))));
        if (inner === 0) return 0;
        const written = new Set<string>();
        collectMutatedRoots(s.body, written, writes);
        const trips =
          s.counted === undefined || written.has(s.counted.name) ? undefined : s.counted.trips;
        return inner === UNBOUNDED || trips === undefined ? UNBOUNDED : inner * Math.max(0, trips);
      }
      default:
        return own(s);
    }
  }
  for (const f of funcs) ofFn(f.name);
  return memo;
}

export function entryReach(m: ModuleDecl, f: FuncDecl): ReadonlySet<string> {
  return reachFrom(m, [f]).fns;
}

export function refusalFor(
  m: ModuleDecl,
  rewritten: Rewritten,
  requests: ReadonlyMap<string, number>,
): string | undefined {
  for (const f of m.funcs) {
    const stage = stageOf(f);
    if (stage === undefined) continue;
    const reach = entryReach(m, f);
    const touches = [...reach].some((n) => rewritten.classesOf.has(n));
    if (!touches) continue;
    if (stage !== 'compute')
      return `an atomic<vec2u> store in the ${stage} entry "${f.name}" is not supported yet: the fragment stage has no request log (issue #${FRAGMENT_ISSUE}).`;
    if (requests.get(f.name) === UNBOUNDED)
      return `the entry "${f.name}" has an atomicStoreMax or atomicStoreMin call in a loop with no compile-time bound, so the number of requests is not known: the unbounded loop is not supported yet (issue #${UNBOUNDED_LOOP_ISSUE}).`;
  }
  return undefined;
}
