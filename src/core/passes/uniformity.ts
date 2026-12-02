// Why: WGSL's `derivative_uniformity` rule (wgsl.txt:17477-17482) and Tint, measured on Chromium 141 and 153,
// set every threshold below: a derivative is refused only in definitely non-uniform flow,
// a barrier unless the flow is definitely uniform.

import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/nodes.js';
import { stageOf } from '../ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../ir/visit.js';
import { BARRIER_INTRINSICS, DERIVATIVE_INTRINSICS, SUBGROUP_INTRINSICS } from '../intrinsics.js';
import type {
  Uniformity,
  Via,
  UniformityViolation,
  UniformityObservation,
  Known,
  Env,
  ReturnDeps,
  UniformitySource,
  Cx,
  Flow,
  Exit,
} from './uniformity/types.js';
import {
  join,
  UNKNOWN,
  rank,
  joinKnown,
  degrade,
  sameEnv,
  sameArgs,
  mergeEnv,
} from './uniformity/lattice.js';
import { classify } from './uniformity/classify.js';
import { targetIndices, rootVarref, bind } from './uniformity/places.js';
import { joinExit, afterLoop, writesIn, pickedBySelect } from './uniformity/flow.js';
import { returnDependencies } from './uniformity/summary.js';
export { sameArgs } from './uniformity/lattice.js';
export type {
  Uniformity,
  Via,
  UniformityViolation,
  UniformityObservation,
  UniformitySource,
} from './uniformity/types.js';

// Why: `workgroupUniformLoad` has a barrier on each side (wgsl.txt:26057), and Tint applies the
// barrier's rule to it (measured). It stays apart from `BARRIER_INTRINSICS`, which the CPU oracle
// reads as a statement to wait at.
const isWorkgroupUniformCall = (fn: string): boolean =>
  BARRIER_INTRINSICS.has(fn) || fn === 'workgroupUniformLoad';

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
