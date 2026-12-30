import type { Expr, FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { stageOf } from '../../ir/nodes.js';
import { DERIVATIVE_INTRINSICS, isKnownIntrinsic } from '../../intrinsics.js';
import { shownNameOf } from '../../ir/shown-name.js';
import { hostNames, isHostCall } from '../../ir/host-functions.js';
import { argAccess } from '../access.js';
import type { Known, Env, Cx, KnownOf, NonUniformSource } from './types.js';
import { choiceOf } from './choice.js';
import { join, UNKNOWN, joinKnown } from './lattice.js';

const isUniformBuiltin = (name: string): boolean =>
  name === 'workgroup_id' ||
  name === 'num_workgroups' ||
  name === 'subgroup_size' ||
  name === 'num_subgroups';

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
  const fields = t.kind === 'struct' ? m.structs.find((s) => s.name === t.name)?.fields : undefined;
  if (t.kind !== 'struct' || fields === undefined) return undefined;
  const parts = fields.map((x) => fieldUniformity(m, t.name, x.name, stage));
  const varies = parts.find((x) => x?.at === 'non-uniform');
  return varies === undefined
    ? { at: 'unknown', why: `"${p.name}"` }
    : { at: 'non-uniform', why: `"${p.name}", which holds ${varies.why}` };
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

export const NON_UNIFORM_BECAUSE: Readonly<Record<NonUniformSource, string>> = {
  memory: 'which reads memory the invocations share',
  'module variable': 'which reads a module variable, which each invocation owns',
  derivative: 'which differences neighbouring invocations',
  recursion: 'which is recursive and hands its result back in a module variable',
};

export const CAPTURED =
  'a captured variable, which the compiler keeps in a module variable that each invocation owns';

export function classify(cx: Cx, env: Env, e: Expr): Known {
  const known = new Map<Expr, Known>();
  const of: KnownOf = (x) => {
    const before = known.get(x);
    if (before !== undefined) return before;
    const whole = classifyWhole(cx, env, x, of);
    const out = withChoice(cx, x, whole, of);
    known.set(x, out);
    return out;
  };
  return of(e);
}

function withChoice(cx: Cx, e: Expr, whole: Known, of: KnownOf): Known {
  if (cx.source.choosesBy?.(e.type) !== undefined)
    return { ...whole, choice: choiceOf(cx, e, whole, of) };
  return whole.choice === undefined ? whole : { ...whole, choice: undefined };
}

function classifyWhole(cx: Cx, env: Env, e: Expr, of: KnownOf): Known {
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
      return env.get(e.name) ?? cx.paramAt.get(e.name) ?? { at: 'unknown', why: `"${e.name}"` };
    }
    case 'varref': {
      // Why: Tint classifies a read by address space and ignores what was written (measured on Chromium
      // 141): `private`, `workgroup` and `read_write` storage are refused even when nothing writes them;
      // `uniform`, read-only storage, a module const and an override are accepted.
      const v = (cx.m.vars ?? []).find((x) => x.name === e.name);
      if (v !== undefined) {
        if (cx.source.isCaptureStore?.(e.name) === true)
          return { at: 'non-uniform', why: CAPTURED };
        return v.space === 'workgroup'
          ? {
              at: 'non-uniform',
              why: `"${shownNameOf(v)}" (workgroup memory, which the whole workgroup writes; read it with workgroupUniformLoad to branch on it)`,
            }
          : {
              at: 'non-uniform',
              why: `"${shownNameOf(v)}" (a module variable, which each invocation owns)`,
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
      return of(base);
    }
    case 'call': {
      const builtin = e.declRef === undefined && !isHostCall(e, hostNames(cx.m));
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
          : joinOf(of, e.args, `${e.fn}(…)`);
      }
      if (cx.source.isCaptureStore?.(e.fn) === true) return { at: 'non-uniform', why: CAPTURED };
      const summary = cx.retDeps(e, cx.f);
      const reaching =
        summary === undefined ? e.args : e.args.filter((_a, i) => summary.result.params.has(i));
      const callee = `${cx.source.calleeText?.(e) ?? e.fn}(…)`;
      const fromArgs = joinOf(of, reaching, callee);
      if (summary?.result.nonUniform !== undefined)
        return {
          at: 'non-uniform',
          why: `${callee}, ${NON_UNIFORM_BECAUSE[summary.result.nonUniform]}`,
        };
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
      return joinOf(of, [e.a, e.b], 'the expression');
    case 'unop':
      return of(e.a);
    case 'construct':
      return e.args.length === 0 ? UNKNOWN : joinOf(of, e.args, 'the expression');
    case 'index':
      return joinOf(of, [e.base, e.idx], 'the expression');
    case 'select':
      return joinOf(of, [e.cond, e.ifTrue, e.ifFalse], 'the expression');
    case 'matchExpr':
      return joinOf(of, [e.scrutinee, ...e.cases.map(([, v]) => v), e.default], 'the expression');
    default:
      return UNKNOWN;
  }
}

function joinOf(of: KnownOf, es: readonly Expr[], fallback: string): Known {
  let out: Known = { at: 'uniform', why: fallback };
  for (const e of es) out = joinKnown(out, of(e));
  return out;
}

export const joinAll = (cx: Cx, env: Env, es: readonly Expr[], fallback: string): Known =>
  joinOf((e) => classify(cx, env, e), es, fallback);
