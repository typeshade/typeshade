// Why: WGSL's `derivative_uniformity` rule (wgsl.txt:17477-17482) and Tint, measured on Chromium 141 and 153,
// set every threshold below: a derivative is refused only in definitely non-uniform flow,
// a barrier unless the flow is definitely uniform.

import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/nodes.js';
import { stageOf } from '../ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../ir/visit.js';
import {
  BARRIER_INTRINSICS,
  DERIVATIVE_INTRINSICS,
  isKnownIntrinsic,
  SUBGROUP_INTRINSICS,
} from '../intrinsics.js';
import { argAccess, eachOperand } from './access.js';
import type { SourceSpan } from '../ir/span.js';
import type { ShaderType } from '../ir/types.js';

export type Uniformity = 'uniform' | 'non-uniform' | 'unknown';

// Why: `workgroupUniformLoad` has a barrier on each side (wgsl.txt:26057), and Tint applies the
// barrier's rule to it (measured). It stays apart from `BARRIER_INTRINSICS`, which the CPU oracle
// reads as a statement to wait at.
const isWorkgroupUniformCall = (fn: string): boolean =>
  BARRIER_INTRINSICS.has(fn) || fn === 'workgroupUniformLoad';

export type Via =
  | 'branch'
  | 'short-circuit'
  | 'conditional'
  | 'loop'
  | 'return'
  | 'loop-return'
  | 'bound-return'
  | 'break'
  | 'continue'
  | 'switch-break';

const isUniformBuiltin = (name: string): boolean =>
  name === 'workgroup_id' ||
  name === 'num_workgroups' ||
  name === 'subgroup_size' ||
  name === 'num_subgroups';

function join(a: Uniformity, b: Uniformity): Uniformity {
  if (a === 'non-uniform' || b === 'non-uniform') return 'non-uniform';
  return a === 'uniform' && b === 'uniform' ? 'uniform' : 'unknown';
}

export interface UniformityViolation {
  readonly fn: string;
  readonly callee: string;
  readonly kind: 'derivative' | 'barrier' | 'subgroup';
  readonly isDerivativeBuiltin: boolean;
  readonly cause: string;
  readonly via: Via;
  readonly span?: SourceSpan;
  readonly call: Extract<Expr, { op: 'call' }>;
}

export interface UniformityObservation {
  readonly stmt: Map<Stmt, Uniformity>;
  readonly call: Map<Expr, Uniformity>;
}

interface Known {
  readonly at: Uniformity;
  readonly why: string;
  readonly via?: Via;
}

const UNKNOWN: Known = { at: 'unknown', why: 'a value this compiler cannot classify' };

const rank = (u: Uniformity): number => (u === 'uniform' ? 0 : u === 'unknown' ? 1 : 2);

function joinKnown(a: Known, b: Known): Known {
  return rank(b.at) > rank(a.at) ? b : a;
}

function degrade(flow: Known, by: Known | undefined): Known {
  return by === undefined ? flow : joinKnown(flow, by);
}

type Env = Map<string, Known>;

function sameEnv(a: Env, b: Env): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) {
    const o = b.get(k);
    if (o === undefined || o.at !== v.at) return false;
  }
  return true;
}

function sameArgs(a: readonly Known[] | undefined, b: readonly Known[] | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  if (a.length !== b.length) return false;
  return a.every((x, i) => x.at === b[i]?.at);
}

function mergeEnv(a: Env, b: Env): Env {
  const out: Env = new Map(a);
  for (const [k, v] of b) {
    const prior = out.get(k);
    out.set(k, prior === undefined ? v : joinKnown(prior, v));
  }
  return out;
}

function paramUniformity(
  m: ModuleDecl,
  f: FuncDecl,
  p: FuncDecl['params'][number],
): Known | undefined {
  const stage = stageOf(f);
  if (stage === undefined) return undefined;
  if (p.builtin !== undefined) {
    return isUniformBuiltin(p.builtin)
      ? { at: 'uniform', why: `"${p.name}" (@builtin(${p.builtin}), uniform across the group)` }
      : { at: 'non-uniform', why: `"${p.name}" (@builtin(${p.builtin}))` };
  }
  if (p.location !== undefined) {
    return {
      at: 'non-uniform',
      why: `"${p.name}" (a ${stage} input at @location(${String(p.location)}))`,
    };
  }
  const t = p.type;
  if (t.kind === 'struct' && m.structs.some((s) => s.name === t.name)) {
    return { at: 'unknown', why: `"${p.name}"` };
  }
  return undefined;
}

function fieldUniformity(
  m: ModuleDecl,
  structName: string,
  field: string,
  stage: string,
): Known | undefined {
  const s = m.structs.find((x) => x.name === structName);
  const f = s?.fields.find((x) => x.name === field);
  if (!f) return undefined;
  if (f.builtin !== undefined) {
    return isUniformBuiltin(f.builtin)
      ? {
          at: 'uniform',
          why: `"${structName}.${field}" (@builtin(${f.builtin}), uniform across the group)`,
        }
      : { at: 'non-uniform', why: `"${structName}.${field}" (@builtin(${f.builtin}))` };
  }
  if (f.location !== undefined) {
    return {
      at: 'non-uniform',
      why: `"${structName}.${field}" (a ${stage} input at @location(${String(f.location)}))`,
    };
  }
  return undefined;
}

// Why: Tint accepts a helper whose result does not depend on its non-uniform argument (measured on
// Chromium 141: five shapes), so a call site joins only the arguments the summary names. Locals are
// flow-insensitive on purpose: a larger summary can only refuse more (#180).

interface Summary {
  readonly params: ReadonlySet<number>;
  // Why: Tint refuses a helper that returns a `private`, `workgroup` or `read_write` storage value
  // and accepts one that returns a `uniform` (measured), so one bit carries the address space out.
  readonly nonUniform: boolean;
}

type ReturnDeps = ReadonlyMap<string, Summary>;

const sameSummary = (a: Summary, b: Summary | undefined): boolean =>
  b !== undefined &&
  a.nonUniform === b.nonUniform &&
  a.params.size === b.params.size &&
  [...a.params].every((x) => b.params.has(x));

function returnDepsOf(
  f: FuncDecl,
  byName: ReadonlyMap<string, FuncDecl>,
  known: ReturnDeps,
  readsNonUniformSpace: (name: string) => boolean,
): Summary {
  const positionOf = new Map(f.params.map((p, i) => [p.name, i]));
  const localDeps = new Map<string, Set<number>>();
  const result = new Set<number>();
  let resultNonUniform = false;
  const localNonUniform = new Set<string>();
  let sawNonUniform = false;

  const depsOf = (e: Expr): Set<number> => {
    const acc = new Set<number>();
    const visit = (x: Expr): void => {
      if (x.op === 'param') {
        const i = positionOf.get(x.name);
        if (i !== undefined) acc.add(i);
        return;
      }
      if (x.op === 'varref') {
        if (readsNonUniformSpace(x.name) || localNonUniform.has(x.name)) sawNonUniform = true;
        for (const d of localDeps.get(x.name) ?? []) acc.add(d);
        return;
      }
      if (x.op === 'call' && byName.has(x.fn)) {
        const summary = known.get(x.fn);
        if (summary !== undefined) {
          if (summary.nonUniform) sawNonUniform = true;
          x.args.forEach((a, i) => {
            if (summary.params.has(i)) visit(a);
          });
          return;
        }
      }
      eachOperand(x, (c, access) => {
        if (access !== 'length') visit(c);
      });
    };
    visit(e);
    return acc;
  };

  const readOf = (e: Expr): { deps: Set<number>; nonUniform: boolean } => {
    sawNonUniform = false;
    const deps = depsOf(e);
    return { deps, nonUniform: sawNonUniform };
  };

  const grow = (name: string, deps: Iterable<number>): void => {
    const prior = localDeps.get(name) ?? new Set<number>();
    for (const d of deps) prior.add(d);
    localDeps.set(name, prior);
  };

  const walk = (stmts: readonly Stmt[], control: ReadonlySet<number>): void => {
    for (const s of stmts) {
      switch (s.s) {
        case 'let': {
          const r = readOf(s.expr);
          grow(s.name, r.deps);
          if (r.nonUniform) localNonUniform.add(s.name);
          break;
        }
        case 'var': {
          if (s.init) {
            const r = readOf(s.init);
            grow(s.name, r.deps);
            if (r.nonUniform) localNonUniform.add(s.name);
          }
          break;
        }
        case 'assign':
        case 'assignOp': {
          const root = rootVarref(s.target);
          if (root !== undefined) {
            const value = readOf(s.expr);
            const indices = targetIndices(s.target).map(readOf);
            grow(root, [...value.deps, ...control, ...indices.flatMap((i) => [...i.deps])]);
            if (value.nonUniform || indices.some((i) => i.nonUniform)) localNonUniform.add(root);
          }
          break;
        }
        case 'return': {
          if (s.expr) {
            const r = readOf(s.expr);
            for (const d of r.deps) result.add(d);
            if (r.nonUniform) resultNonUniform = true;
          }
          for (const d of control) result.add(d);
          break;
        }
        case 'if': {
          const all = new Set<number>(control);
          for (const arm of s.arms) {
            const c = readOf(arm.cond);
            if (c.nonUniform) resultNonUniform = true;
            for (const d of c.deps) all.add(d);
            walk(arm.body, new Set([...control, ...c.deps]));
          }
          if (s.elseBody) walk(s.elseBody, all);
          break;
        }
        case 'for': {
          walk([s.init], control);
          const loopCond = readOf(s.cond);
          if (loopCond.nonUniform) resultNonUniform = true;
          const inner = new Set([
            ...control,
            ...loopCond.deps,
            ...exitConditions(s.body, LOOP_JUMPS).flatMap((c) => [...depsOf(c)]),
          ]);
          walk(s.body, inner);
          walk([s.update], inner);
          break;
        }
        case 'switch': {
          const scrut = readOf(s.scrut);
          if (scrut.nonUniform) resultNonUniform = true;
          const inner = new Set([...control, ...scrut.deps]);
          const caseControl = (body: readonly Stmt[]): Set<number> =>
            new Set([
              ...inner,
              ...exitConditions(body, SWITCH_JUMPS).flatMap((c) => [...depsOf(c)]),
            ]);
          for (const cs of s.cases) walk(cs.body, caseControl(cs.body));
          if (s.defaultBody) walk(s.defaultBody, caseControl(s.defaultBody));
          break;
        }
        default:
          break;
      }
    }
  };

  const size = (): number =>
    [...localDeps.values()].reduce((n, v) => n + v.size, 0) +
    result.size +
    localNonUniform.size +
    (resultNonUniform ? 1 : 0);
  for (let i = 0; i <= f.body.length + 2; i++) {
    const before = size();
    walk(f.body, new Set());
    if (size() === before) break;
  }
  return { params: result, nonUniform: resultNonUniform };
}

const LOOP_JUMPS: ReadonlySet<Stmt['s']> = new Set(['break', 'continue']);
const SWITCH_JUMPS: ReadonlySet<Stmt['s']> = new Set(['break']);

function exitConditions(body: readonly Stmt[], jumps: ReadonlySet<Stmt['s']>): Expr[] {
  const out: Expr[] = [];
  const holds = (stmts: readonly Stmt[], js: ReadonlySet<Stmt['s']>): boolean => {
    let found = false;
    for (const s of stmts) {
      if (js.has(s.s)) found = true;
      else if (s.s === 'if') {
        const arms = [...s.arms.map((a) => a.body), ...(s.elseBody ? [s.elseBody] : [])];
        if (arms.map((b) => holds(b, js)).some(Boolean)) {
          out.push(...s.arms.map((a) => a.cond));
          found = true;
        }
      } else if (s.s === 'switch') {
        const inner = new Set([...js].filter((j) => j !== 'break'));
        const cases = [...s.cases.map((c) => c.body), ...(s.defaultBody ? [s.defaultBody] : [])];
        if (cases.map((b) => holds(b, inner)).some(Boolean)) {
          out.push(s.scrut);
          found = true;
        }
      }
    }
    return found;
  };
  holds(body, jumps);
  return out;
}

function returnDependencies(
  m: ModuleDecl,
  byName: ReadonlyMap<string, FuncDecl>,
  readsNonUniformSpace: (name: string) => boolean,
): ReturnDeps {
  const out = new Map<string, Summary>();
  for (const f of m.funcs) out.set(f.name, { params: new Set(), nonUniform: false });
  for (let round = 0; round <= m.funcs.length + 1; round++) {
    let changed = false;
    for (const f of m.funcs) {
      const next = returnDepsOf(f, byName, out, readsNonUniformSpace);
      if (!sameSummary(next, out.get(f.name))) {
        out.set(f.name, next);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return out;
}

export interface UniformitySource {
  readonly builtIfs?: ReadonlyMap<Stmt, 'short-circuit' | 'conditional'>;
  readonly calleeText?: (call: Extract<Expr, { op: 'call' }>) => string | undefined;
  readonly observe?: UniformityObservation;
}

interface Cx {
  readonly m: ModuleDecl;
  readonly f: FuncDecl;
  readonly paramAt: ReadonlyMap<string, Known>;
  readonly retDeps: ReturnDeps;
  readonly source: UniformitySource;
}

function classify(cx: Cx, env: Env, e: Expr): Known {
  switch (e.op) {
    case 'lit':
    case 'constref':
      return { at: 'uniform', why: 'a constant' };
    case 'overrideref':
      return { at: 'uniform', why: `override "${e.name}"` };
    case 'param': {
      const p = cx.f.params.find((x) => x.name === e.name);
      const own = p && paramUniformity(cx.m, cx.f, p);
      if (own) return own;
      return cx.paramAt.get(e.name) ?? { at: 'unknown', why: `"${e.name}"` };
    }
    case 'varref': {
      // Why: Tint classifies a read by address space and ignores what was written (measured on Chromium
      // 141): `private`, `workgroup` and `read_write` storage are refused even when nothing writes them;
      // `uniform`, read-only storage, a module const and an override are accepted.
      const v = (cx.m.vars ?? []).find((x) => x.name === e.name);
      if (v !== undefined) {
        return v.space === 'workgroup'
          ? {
              at: 'non-uniform',
              why: `"${e.name}" (workgroup memory, which the whole workgroup writes; read it with workgroupUniformLoad to branch on it)`,
            }
          : {
              at: 'non-uniform',
              why: `"${e.name}" (a module variable, which each invocation owns)`,
            };
      }
      const b = cx.m.bindings.find((x) => x.name === e.name);
      if (b !== undefined) {
        if (b.space === 'uniform') return { at: 'uniform', why: `uniform "${e.name}"` };
        if (b.space === 'storage') {
          return b.access === 'read_write'
            ? { at: 'non-uniform', why: `"${e.name}" (a read_write storage buffer)` }
            : { at: 'uniform', why: `read-only storage "${e.name}"` };
        }
        return { at: 'unknown', why: `"${e.name}"` };
      }
      const local = env.get(e.name);
      if (local) return local;
      return { at: 'unknown', why: `"${e.name}"` };
    }
    case 'member': {
      const base = e.base;
      if (base.op === 'param') {
        const p = cx.f.params.find((x) => x.name === base.name);
        const stage = stageOf(cx.f);
        if (p?.type.kind === 'struct' && stage !== undefined) {
          const known = fieldUniformity(cx.m, p.type.name, e.field, stage);
          if (known) return known;
        }
      }
      return classify(cx, env, base);
    }
    case 'call': {
      const builtin = e.declRef === undefined;
      if (builtin && e.fn === 'workgroupUniformLoad') {
        return { at: 'uniform', why: 'workgroupUniformLoad(…), one value for the workgroup' };
      }
      if (builtin && e.args.length > 0 && e.args.every((_, k) => argAccess(e.fn, k) === 'length')) {
        return { at: 'uniform', why: `${e.fn}(…), the size of the bound buffer` };
      }
      if (builtin && DERIVATIVE_INTRINSICS.has(e.fn)) {
        return { at: 'non-uniform', why: `${e.fn}(…), which differences neighbouring invocations` };
      }
      if (builtin && isKnownIntrinsic(e.fn)) {
        return e.args.length === 0
          ? { at: 'unknown', why: `${e.fn}(…)` }
          : joinAll(cx, env, e.args, `${e.fn}(…)`);
      }
      const summary = cx.retDeps.get(e.fn);
      const reaching =
        summary === undefined ? e.args : e.args.filter((_a, i) => summary.params.has(i));
      const callee = `${cx.source.calleeText?.(e) ?? e.fn}(…)`;
      const fromArgs = joinAll(cx, env, reaching, callee);
      if (summary?.nonUniform === true) {
        return { at: 'non-uniform', why: `${callee}, which reads memory the invocations share` };
      }
      // Why: Tint refuses `edge(v.uv.x)` for `edge(x) { return x > 0.5 }` and accepts `edge(k)` on a
      // uniform (measured, Chromium 141), so a user call is at least `unknown` and at most as uniform
      // as the arguments its result depends on.
      return {
        at: join('unknown', fromArgs.at),
        why: fromArgs.at === 'non-uniform' ? fromArgs.why : callee,
      };
    }
    case 'binop':
    case 'compare':
    case 'logical':
      return joinAll(cx, env, [e.a, e.b], 'the expression');
    case 'unop':
      return classify(cx, env, e.a);
    case 'construct':
      return e.args.length === 0 ? UNKNOWN : joinAll(cx, env, e.args, 'the expression');
    case 'index':
      return joinAll(cx, env, [e.base, e.idx], 'the expression');
    case 'select':
      return joinAll(cx, env, [e.cond, e.ifTrue, e.ifFalse], 'the expression');
    case 'matchExpr':
      return joinAll(
        cx,
        env,
        [e.scrutinee, ...e.cases.map(([, v]) => v), e.default],
        'the expression',
      );
    default:
      return UNKNOWN;
  }
}

function joinAll(cx: Cx, env: Env, es: readonly Expr[], fallback: string): Known {
  let out: Known = { at: 'uniform', why: fallback };
  for (const e of es) out = joinKnown(out, classify(cx, env, e));
  return out;
}

interface Flow {
  env: Env;
  at: Uniformity;
  why: string;
  via?: Via;
  // Why: Tint accepts a `discard` under a non-uniform condition above a derivative, since the
  // invocation is demoted to a helper, so only a `return` diverges (measured).
  diverged: Known | undefined;
  broke?: Exit;
  continued?: Exit;
}

interface Exit {
  readonly env: Env;
  readonly at?: Known;
}

function joinExit(a: Exit | undefined, b: Exit | undefined): Exit | undefined {
  if (a === undefined || b === undefined) return a ?? b;
  const at = a.at === undefined ? b.at : degrade(a.at, b.at);
  return { env: mergeEnv(a.env, b.env), ...(at === undefined ? {} : { at }) };
}

const afterLoop = (via: Via | undefined): Via =>
  via === 'loop' || via === 'bound-return' ? 'bound-return' : 'loop-return';

function writesIn(stmts: readonly Stmt[]): number {
  let n = 0;
  const count = (s: Stmt): void => {
    if (s.s === 'let' || s.s === 'var' || s.s === 'assign' || s.s === 'assignOp') n++;
    eachStmtExpr(s, () => undefined, count);
  };
  for (const s of stmts) count(s);
  return n;
}

export function uniformityViolations(
  m: ModuleDecl,
  source: UniformitySource = {},
): UniformityViolation[] {
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const readsNonUniformSpace = (name: string): boolean => {
    if ((m.vars ?? []).some((v) => v.name === name)) return true;
    const b = m.bindings.find((x) => x.name === name);
    return b !== undefined && b.space === 'storage' && b.access === 'read_write';
  };

  const retDeps = returnDependencies(m, byName, readsNonUniformSpace);
  const isEntry = (name: string): boolean => {
    const f = byName.get(name);
    return f !== undefined && stageOf(f) !== undefined;
  };
  const entrySeed = (name: string): Known =>
    isEntry(name) ? { at: 'uniform', why: 'the entry' } : { at: 'uniform', why: 'no call of it' };

  const seedArgs = (name: string, positions: readonly Known[]): Map<string, Known> => {
    const f = byName.get(name);
    const out = new Map<string, Known>();
    if (f === undefined) return out;
    f.params.forEach((p, i) => {
      const at = positions[i];
      if (at !== undefined) out.set(p.name, at);
    });
    return out;
  };

  let startAt = new Map<string, Known>(m.funcs.map((f) => [f.name, entrySeed(f.name)]));
  let startArgs = new Map<string, readonly Known[]>();
  for (let round = 0; round <= m.funcs.length + 1; round++) {
    const next = new Map<string, Known>();
    const nextArgs = new Map<string, readonly Known[]>();
    const record = (callee: string, at: Known, args: readonly Known[]): void => {
      if (!byName.has(callee) || isEntry(callee)) return;
      const prior = next.get(callee);
      next.set(callee, prior === undefined ? at : joinKnown(prior, at));
      const priorArgs = nextArgs.get(callee);
      nextArgs.set(
        callee,
        priorArgs === undefined
          ? args
          : args.map((a, i) => {
              const p = priorArgs[i];
              return p === undefined ? a : joinKnown(p, a);
            }),
      );
    };
    for (const f of m.funcs) {
      walkFunction(
        m,
        f,
        startAt.get(f.name),
        seedArgs(f.name, startArgs.get(f.name) ?? []),
        retDeps,
        source,
        [],
        record,
      );
    }
    for (const f of m.funcs) if (!next.has(f.name)) next.set(f.name, entrySeed(f.name));
    const settled =
      m.funcs.every((f) => next.get(f.name)?.at === startAt.get(f.name)?.at) &&
      m.funcs.every((f) => sameArgs(nextArgs.get(f.name), startArgs.get(f.name)));
    startAt = next;
    startArgs = nextArgs;
    if (settled) break;
  }

  const found: UniformityViolation[] = [];
  for (const f of m.funcs) {
    walkFunction(
      m,
      f,
      startAt.get(f.name),
      seedArgs(f.name, startArgs.get(f.name) ?? []),
      retDeps,
      source,
      found,
      () => undefined,
      source.observe,
    );
  }
  const byCall = new Map<string, UniformityViolation>();
  for (const v of found) {
    const at = v.span === undefined ? `-|${v.cause}|${v.via}` : String(v.span.start);
    byCall.set(`${v.fn}|${v.callee}|${v.kind}|${at}`, v);
  }
  return [...byCall.values()];
}

function walkFunction(
  m: ModuleDecl,
  f: FuncDecl,
  start: Known | undefined,
  paramAt: ReadonlyMap<string, Known>,
  retDeps: ReturnDeps,
  source: UniformitySource,
  found: UniformityViolation[],
  record: (callee: string, at: Known, args: readonly Known[]) => void,
  observe?: UniformityObservation,
): void {
  const cx: Cx = { m, f, paramAt, retDeps, source };
  const note = <K>(into: Map<K, Uniformity>, key: K, at: Uniformity): void => {
    const prior = into.get(key);
    into.set(key, prior === undefined ? at : join(prior, at));
  };
  const entry: Flow = {
    env: new Map(),
    at: start?.at ?? 'unknown',
    why: start?.why ?? 'the control flow this function is called under',
    ...(start?.via === undefined ? {} : { via: start.via }),
    diverged: undefined,
  };
  let breakLeaves: 'loop' | 'switch' = 'loop';
  let loopBase: Uniformity = entry.at;
  let armDepth = 0;

  const narrowed = (flow: Flow, cond: Expr, via: 'short-circuit' | 'conditional'): Flow => {
    const c = classify(cx, flow.env, cond);
    if (c.at !== 'non-uniform') return flow;
    const to = degrade({ at: flow.at, why: flow.why, via: flow.via }, { ...c, via });
    return { ...flow, at: to.at, why: to.why, via: to.via };
  };

  const checkExpr = (e: Expr, flow: Flow): void => {
    if (e.op === 'logical') {
      checkExpr(e.a, flow);
      checkExpr(e.b, narrowed(flow, e.a, 'short-circuit'));
      return;
    }
    if (e.op === 'select' && e.cond.type.kind === 'scalar' && !pickedBySelect(e.type)) {
      checkExpr(e.cond, flow);
      const arms = narrowed(flow, e.cond, 'conditional');
      checkExpr(e.ifTrue, arms);
      checkExpr(e.ifFalse, arms);
      return;
    }
    if (e.op === 'call') checkCall(e, flow);
    mapChildren(e, (c) => {
      checkExpr(c, flow);
      return c;
    });
  };

  const checkCall = (x: Extract<Expr, { op: 'call' }>, flow: Flow): void => {
    const own: Known = { at: flow.at, why: flow.why, via: flow.via };
    const { at, why, via } = flow.diverged === undefined ? own : degrade(flow.diverged, own);
    if (observe !== undefined) note(observe.call, x, at);
    record(
      x.fn,
      { at, why, via },
      x.args.map((a) => classify(cx, flow.env, a)),
    );
    if (x.declRef !== undefined) return;
    if (DERIVATIVE_INTRINSICS.has(x.fn)) {
      if (at === 'non-uniform') {
        found.push({
          fn: f.name,
          callee: x.fn,
          kind: 'derivative',
          isDerivativeBuiltin: /^(dpdx|dpdy|fwidth)/.test(x.fn),
          cause: why,
          via: via ?? 'branch',
          span: x.span,
          call: x,
        });
      }
    } else if (SUBGROUP_INTRINSICS.has(x.fn)) {
      // Why: Tint gives a subgroup function the barrier's rule (change 0117, measured).
      if (at === 'non-uniform' || at === 'unknown') {
        found.push({
          fn: f.name,
          callee: x.fn,
          kind: 'subgroup',
          isDerivativeBuiltin: false,
          cause: at === 'non-uniform' ? why : `${why}, which this compiler cannot prove uniform`,
          via: via ?? 'branch',
          span: x.span,
          call: x,
        });
      }
    } else if (
      isWorkgroupUniformCall(x.fn) &&
      (at === 'non-uniform' ||
        (at === 'unknown' && (x.fn !== 'workgroupUniformLoad' || armDepth > 0)))
    ) {
      found.push({
        fn: f.name,
        callee: x.fn,
        kind: 'barrier',
        isDerivativeBuiltin: false,
        cause: at === 'non-uniform' ? why : `${why}, which this compiler cannot prove uniform`,
        via: via ?? 'branch',
        span: x.span,
        call: x,
      });
    }
  };

  const walk = (stmts: readonly Stmt[], flow: Flow): Flow => {
    let cur = flow;
    for (const s of stmts) {
      if (observe !== undefined) {
        const own: Known = { at: cur.at, why: cur.why };
        note(observe.stmt, s, (cur.diverged === undefined ? own : degrade(cur.diverged, own)).at);
      }
      eachStmtExpr(
        s,
        (e) => checkExpr(e, cur),
        () => undefined,
      );
      switch (s.s) {
        case 'let':
          cur = { ...cur, env: bind(cur, s.name, classify(cx, cur.env, s.expr)) };
          break;
        case 'var':
          cur = {
            ...cur,
            env: bind(cur, s.name, s.init ? classify(cx, cur.env, s.init) : UNKNOWN),
          };
          break;
        case 'assign':
        case 'assignOp': {
          const root = rootVarref(s.target);
          if (root !== undefined) {
            const v = classify(cx, cur.env, s.expr);
            const under: Known = { at: cur.at, why: cur.why };
            const whole = targetIndices(s.target).reduce(
              (acc, i) => joinKnown(acc, classify(cx, cur.env, i)),
              joinKnown(v, under),
            );
            const old =
              s.s === 'assign' && s.target.op === 'varref' ? undefined : cur.env.get(root);
            cur = { ...cur, env: bind(cur, root, old ? joinKnown(old, whole) : whole) };
          }
          break;
        }
        case 'if': {
          const built = cx.source.builtIfs?.get(s);
          const walkBody = built === undefined ? walkArm : walk;
          const via: Via = built ?? 'branch';
          let merged: Env | undefined;
          let after = cur;
          let armsCond: Known = { at: 'uniform', why: cur.why };
          for (const arm of s.arms) {
            const c = classify(cx, cur.env, arm.cond);
            armsCond = joinKnown(armsCond, c);
            const inner = walkBody(arm.body, {
              env: new Map(cur.env),
              at: join(cur.at, c.at),
              why: c.at === 'uniform' ? cur.why : c.why,
              via: c.at === 'uniform' ? cur.via : via,
              diverged: cur.diverged,
            });
            merged = merged === undefined ? inner.env : mergeEnv(merged, inner.env);
            if (inner.diverged !== undefined && cur.diverged === undefined) {
              after = { ...after, diverged: inner.diverged };
            }
            after = rejoin(after, inner);
          }
          if (s.elseBody) {
            const inner = walkBody(s.elseBody, {
              env: new Map(cur.env),
              at: join(cur.at, armsCond.at),
              why: armsCond.at === 'uniform' ? cur.why : armsCond.why,
              via: armsCond.at === 'uniform' ? cur.via : via,
              diverged: cur.diverged,
            });
            merged = merged === undefined ? inner.env : mergeEnv(merged, inner.env);
            if (inner.diverged !== undefined && cur.diverged === undefined) {
              after = { ...after, diverged: inner.diverged };
            }
            after = rejoin(after, inner);
          }
          cur = { ...after, env: merged === undefined ? cur.env : mergeEnv(cur.env, merged) };
          break;
        }
        case 'for': {
          // Why: Tint refuses a `workgroupUniformLoad` in `i < lid.x + workgroupUniformLoad(w)`, since the
          // condition is a `break` at the top of the body (measured).
          const outer = walk([s.init], cur);
          let env = outer.env;
          let enter: Known = { at: outer.at, why: outer.why, via: outer.via };
          let diverged = outer.diverged;
          let broke: Exit | undefined;
          const saved = { breakLeaves, loopBase };
          breakLeaves = 'loop';
          const rounds = 2 * writesIn(s.body) + 4;
          for (let i = 0; i <= rounds; i++) {
            const c = classify(cx, env, s.cond);
            const named = degrade(enter, { ...c, via: 'loop' });
            const iteration: Flow = {
              env: new Map(env),
              at: named.at,
              why: named.why,
              via: named.via,
              diverged,
            };
            checkExpr(s.cond, { ...iteration, at: enter.at, why: enter.why, via: enter.via });
            loopBase = iteration.at;
            const body = walk(s.body, iteration);
            const afterUpdate = walk([s.update], {
              ...body,
              env: body.continued ? mergeEnv(body.env, body.continued.env) : body.env,
            });
            const next = mergeEnv(env, afterUpdate.env);
            const exits = c.at === 'non-uniform' ? { ...c, via: 'loop' as const } : undefined;
            const nextEnter = degrade(
              degrade(degrade(enter, exits), body.broke?.at),
              body.continued?.at,
            );
            const nextDiverged =
              diverged ??
              (afterUpdate.diverged && {
                ...afterUpdate.diverged,
                via: afterLoop(afterUpdate.diverged.via),
              });
            const settled =
              sameEnv(next, env) && nextEnter.at === enter.at && nextDiverged?.at === diverged?.at;
            env = next;
            enter = nextEnter;
            diverged = nextDiverged;
            broke = body.broke;
            if (settled) break;
          }
          ({ breakLeaves, loopBase } = saved);
          cur = { ...outer, env: broke ? mergeEnv(env, broke.env) : env, diverged };
          break;
        }
        case 'switch': {
          const c = classify(cx, cur.env, s.scrut);
          const inner = join(cur.at, c.at);
          const w = c.at === 'uniform' ? cur.why : c.why;
          const via = c.at === 'uniform' ? cur.via : 'branch';
          let merged: Env | undefined;
          let diverged = cur.diverged;
          let after = cur;
          const leaves = breakLeaves;
          breakLeaves = 'switch';
          for (const body of [
            ...s.cases.map((x) => x.body),
            ...(s.defaultBody ? [s.defaultBody] : []),
          ]) {
            const out = walkArm(body, {
              env: new Map(cur.env),
              at: inner,
              why: w,
              via,
              diverged: cur.diverged,
            });
            const landed = out.broke ? mergeEnv(out.env, out.broke.env) : out.env;
            merged = merged === undefined ? landed : mergeEnv(merged, landed);
            diverged = diverged ?? out.diverged;
            after = rejoin(after, { ...out, broke: undefined });
          }
          breakLeaves = leaves;
          cur = {
            ...after,
            diverged,
            env: merged === undefined ? cur.env : mergeEnv(cur.env, merged),
          };
          break;
        }
        case 'return':
          if (cur.at !== 'uniform' && cur.diverged === undefined) {
            cur = {
              ...cur,
              diverged: {
                at: cur.at,
                why: cur.why,
                via: rank(cur.at) > rank(loopBase) ? 'return' : cur.via,
              },
            };
          }
          break;
        case 'break':
        case 'continue': {
          // Why: Tint accepts a barrier beside `if (done(i)) { break; }` for a `done` this walk cannot
          // see through (measured), so only a jump in definitely non-uniform flow narrows what follows.
          const exit: Exit = {
            env: cur.env,
            ...(cur.at === 'non-uniform'
              ? {
                  at: {
                    at: cur.at,
                    why: cur.why,
                    via:
                      s.s === 'continue'
                        ? 'continue'
                        : breakLeaves === 'switch'
                          ? 'switch-break'
                          : 'break',
                  },
                }
              : {}),
          };
          cur =
            s.s === 'break'
              ? { ...cur, broke: joinExit(cur.broke, exit) }
              : { ...cur, continued: joinExit(cur.continued, exit) };
          break;
        }
        default:
          break;
      }
    }
    return cur;
  };

  const walkArm = (stmts: readonly Stmt[], flow: Flow): Flow => {
    armDepth++;
    try {
      return walk(stmts, flow);
    } finally {
      armDepth--;
    }
  };

  const rejoin = (after: Flow, arm: Flow): Flow => {
    const broke = joinExit(after.broke, arm.broke);
    const continued = joinExit(after.continued, arm.continued);
    const { at, why, via } = degrade(
      degrade({ at: after.at, why: after.why, via: after.via }, arm.broke?.at),
      arm.continued?.at,
    );
    return {
      ...after,
      at,
      why,
      ...(via === undefined ? {} : { via }),
      ...(broke === undefined ? {} : { broke }),
      ...(continued === undefined ? {} : { continued }),
    };
  };

  walk(f.body, entry);
}

function pickedBySelect(t: ShaderType): boolean {
  return t.kind === 'scalar' || t.kind === 'vec' || t.kind === 'f64';
}

// Why: WGSL taints a written variable with every index of the target, and Tint refuses
// `a[u32(x)] = y` followed by a read of `a[0]` on a non-uniform `x` (measured).
function targetIndices(target: Expr): Expr[] {
  switch (target.op) {
    case 'index':
      return [target.idx, ...targetIndices(target.base)];
    case 'member':
      return targetIndices(target.base);
    default:
      return [];
  }
}

function rootVarref(target: Expr): string | undefined {
  switch (target.op) {
    case 'varref':
      return target.name;
    case 'member':
      return rootVarref(target.base);
    case 'index':
      return rootVarref(target.base);
    default:
      return undefined;
  }
}

function bind(flow: Flow, name: string, value: Known): Env {
  const next = new Map(flow.env);
  next.set(name, value);
  return next;
}
