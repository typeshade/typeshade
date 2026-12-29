import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../ir/visit.js';
import { DERIVATIVE_INTRINSICS, SUBGROUP_INTRINSICS } from '../../intrinsics.js';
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
} from './types.js';
import {
  join,
  UNKNOWN,
  rank,
  joinKnown,
  degrade,
  sameEnv,
  mergeEnv,
  firstWidest,
  under,
} from './lattice.js';
import { classify } from './classify.js';
import { hostNames, isHostCall } from '../../ir/host-functions.js';
import { afterCalls } from './after-calls.js';
import { targetIndices, isCaptured, bind } from './places.js';
import { targetRoot } from '../opt/expr-utils/roots.js';
import { isWorkgroupUniformCall } from './workgroup-uniform-call.js';
import { joinExit, rejoin, afterLoop, writesIn } from './flow.js';
import type { ExprBranches } from './branch-of.js';
import { chosenUnder, dispatchOn } from './choice.js';
import { isBuiltinCall } from '../../builtin-ids.js';

export function walkFunction(
  m: ModuleDecl,
  f: FuncDecl,
  start: Known | undefined,
  paramAt: ReadonlyMap<string, Known>,
  retDeps: ReturnDeps,
  branches: ExprBranches,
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
    env: new Map(
      f.params.flatMap((p) => {
        const at = paramAt.get(p.name);
        return p.mode === 'inout' && at !== undefined && at.at !== 'unknown'
          ? [[p.name, at] as const]
          : [];
      }),
    ),
    at: start?.at ?? 'unknown',
    why: start?.why ?? 'the control flow this function is called under',
    ...(start?.via === undefined ? {} : { via: start.via }),
    unproven: start?.unproven,
    diverged: undefined,
  };
  let breakLeaves: 'loop' | 'switch' = 'loop';
  let loopBase: Uniformity = entry.at;
  let armDepth = 0;

  const narrowed = (flow: Flow, cond: Expr, via: Via): Flow => {
    const value = classify(cx, flow.env, cond);
    if (value.at !== 'non-uniform') return flow;
    const chosen = via === 'dispatch' ? dispatchOn(cx, flow.env, cond) : undefined;
    const by = { ...(chosen?.cause ?? value), via: chosen?.via ?? via };
    if (chosen?.isProven === false) return { ...flow, unproven: flow.unproven ?? by };
    const to = degrade({ at: flow.at, why: flow.why, via: flow.via }, by);
    return { ...flow, at: to.at, why: to.why, via: to.via };
  };

  const checkExpr = (e: Expr, at: Flow, ahead?: Flow): void => {
    const isAhead = ahead !== undefined && branches.takesSlot(e);
    const flow = isAhead ? ahead : at;
    const lifted = isAhead ? undefined : ahead;
    const branch = branches.of(e);
    if (branch !== undefined) {
      checkExpr(branch.test, flow, lifted);
      const inside = narrowed(flow, branch.test, branch.via);
      for (const arm of branch.arms)
        checkExpr(arm, inside, branches.runsAheadOfSwitch(branch, arm) ? flow : undefined);
      return;
    }
    if (e.op === 'call') checkCall(e, flow);
    if (
      observe !== undefined &&
      e.op === 'member' &&
      source.choosesBy?.(e.base.type) === 'function'
    ) {
      const { choice, at: whole } = classify(cx, flow.env, e.base);
      note(observe.slot, e, choice?.at ?? whole);
    }
    mapChildren(e, (c) => {
      checkExpr(c, flow, lifted);
      return c;
    });
  };

  const checkCall = (x: Extract<Expr, { op: 'call' }>, flow: Flow): void => {
    const own: Known = { at: flow.at, why: flow.why, via: flow.via };
    const { at, why, via } = flow.diverged === undefined ? own : degrade(flow.diverged, own);
    const { unproven } = flow;
    if (observe !== undefined) note(observe.call, x, unproven ? 'non-uniform' : at);
    const args = x.args.map((a) => classify(cx, flow.env, a));
    if (!isBuiltinCall(x)) record(x.fn, { at, why, via, unproven }, args);
    if (x.declRef !== undefined || isHostCall(x, hostNames(cx.m))) return;
    if (DERIVATIVE_INTRINSICS.has(x.fn)) {
      const isProven = at === 'non-uniform';
      const reached = isProven ? { why, via } : unproven;
      if (reached !== undefined) {
        found.push({
          fn: f.name,
          callee: x.fn,
          kind: 'derivative',
          isDerivativeBuiltin: /^(dpdx|dpdy|fwidth)/.test(x.fn),
          cause: reached.why,
          via: reached.via ?? 'branch',
          isProven,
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
          isProven: true,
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
        isProven: true,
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
        const { at } = cur.diverged === undefined ? own : degrade(cur.diverged, own);
        note(observe.stmt, s, cur.unproven ? 'non-uniform' : at);
      }
      eachStmtExpr(
        s,
        (e) => checkExpr(e, cur),
        () => undefined,
      );
      const before = cur;
      if (s.s !== 'for') {
        eachStmtExpr(
          s,
          (e) => (cur = afterCalls(cx, e, cur)),
          () => undefined,
        );
      }
      switch (s.s) {
        case 'let':
          cur = { ...cur, env: bind(cur, s.name, classify(cx, before.env, s.expr)) };
          break;
        case 'var':
          cur = {
            ...cur,
            env: bind(cur, s.name, s.init ? classify(cx, before.env, s.init) : UNKNOWN),
          };
          break;
        case 'assign':
        case 'assignOp': {
          const root = targetRoot(s.target);
          if (root !== undefined) {
            const v = classify(cx, cur.env, s.expr);
            const around: Known = { at: cur.at, why: cur.why };
            const whole = targetIndices(s.target).reduce(
              (acc, i) => joinKnown(acc, classify(cx, cur.env, i)),
              joinKnown(v, around),
            );
            const old =
              s.s === 'assign' && s.target.op === 'varref' ? undefined : before.env.get(root);
            const next = old ? joinKnown(old, whole) : { ...whole, choice: chosenUnder(v, around) };
            const held = next.at === 'unknown' && isCaptured(s.target) ? old : next;
            cur = { ...cur, env: bind(cur, root, held) };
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
            if (armsCond.at === 'non-uniform')
              checkExpr(arm.cond, { ...cur, ...degrade(cur, { ...armsCond, via }) });
            const reached = armsCond.at === 'non-uniform' ? joinKnown(c, armsCond) : c;
            armsCond = joinKnown(armsCond, c);
            const inner = walkBody(arm.body, {
              env: new Map(cur.env),
              ...under(cur, { ...reached, via }),
              diverged: cur.diverged,
            });
            merged = merged === undefined ? inner.env : mergeEnv(merged, inner.env);
            after = rejoin(after, inner);
          }
          if (s.elseBody) {
            const inner = walkBody(s.elseBody, {
              env: new Map(cur.env),
              ...under(cur, { ...armsCond, via }),
              diverged: cur.diverged,
            });
            merged = merged === undefined ? inner.env : mergeEnv(merged, inner.env);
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
              unproven: outer.unproven,
              diverged,
            };
            checkExpr(s.cond, { ...iteration, at: enter.at, why: enter.why, via: enter.via });
            loopBase = iteration.at;
            const body = walk(s.body, afterCalls(cx, s.cond, iteration));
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
            const nextDiverged = firstWidest(
              diverged,
              afterUpdate.diverged && {
                ...afterUpdate.diverged,
                via: afterLoop(afterUpdate.diverged.via),
              },
            );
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
          const side = under(cur, { ...c, via: 'branch' });
          let merged: Env | undefined;
          let after = cur;
          const leaves = breakLeaves;
          breakLeaves = 'switch';
          for (const body of [
            ...s.cases.map((x) => x.body),
            ...(s.defaultBody ? [s.defaultBody] : []),
          ]) {
            const out = walkArm(body, {
              env: new Map(cur.env),
              ...side,
              diverged: cur.diverged,
            });
            const landed = out.broke ? mergeEnv(out.env, out.broke.env) : out.env;
            merged = merged === undefined ? landed : mergeEnv(merged, landed);
            after = rejoin(after, { ...out, broke: undefined });
          }
          breakLeaves = leaves;
          cur = {
            ...after,
            env: merged === undefined ? cur.env : mergeEnv(cur.env, merged),
          };
          break;
        }
        case 'return':
          if (cur.at !== 'uniform') {
            const via = rank(cur.at) > rank(loopBase) ? 'return' : cur.via;
            cur = {
              ...cur,
              diverged: firstWidest(cur.diverged, {
                at: cur.at,
                why: cur.why,
                via,
              }),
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

  walk(f.body, entry);
}
