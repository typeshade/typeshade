import type { BuiltIf } from './uniformity/types.js';
import { applyRewrite } from './derivative-rewrite/emit.js';

// Implements: Rule 8.5 (docs/language-design.md; traced in reqs/).

import type { Expr, ModuleDecl, Stmt } from '../ir/nodes.js';
import {
  uniformityViolations,
  type UniformityObservation,
  type UniformitySource,
  type Uniformity,
  type UniformityViolation,
  type Via,
} from './uniformity.js';
import { reasonKey, Refusal, type DerivativeRewriteReason } from './derivative-rewrite/refusal.js';
import type { Call, TargetPlan, Site, Level } from './derivative-rewrite/types.js';
import { calledNames } from './derivative-rewrite/walk.js';
import { chainOf, nameOf, sameChain, linearGroup } from './derivative-rewrite/chain.js';
import { planOf } from './derivative-rewrite/plan.js';
export { reasonKey } from './derivative-rewrite/refusal.js';
export type { DerivativeRewriteReason } from './derivative-rewrite/refusal.js';

export interface DerivativeRewrite {
  readonly module: ModuleDecl;
  readonly builtIfs: ReadonlyMap<Stmt, BuiltIf>;
  readonly unreached: ReadonlyMap<string, DerivativeRewriteReason>;
}

const MAX_ROUNDS = 256;

export function rewriteDerivatives(
  m: ModuleDecl,
  source: UniformitySource = {},
): DerivativeRewrite {
  const builtIfs = new Map(source.builtIfs ?? []);
  const unreached = new Map<string, DerivativeRewriteReason>();
  const given = new Set<string>();
  const clones = new Set<string>();
  let cur = m;
  for (let round = 0; ; round++) {
    const observe: UniformityObservation = {
      stmt: new Map(),
      call: new Map(),
      slot: new Map(),
    };
    const found = uniformityViolations(cur, { ...source, builtIfs, observe }).filter(
      (v) => v.kind === 'derivative' && !given.has(reasonKey(v)),
    );
    if (found.length === 0) break;
    if (round === MAX_ROUNDS) {
      for (const v of found) unreached.set(reasonKey(v), { kind: 'rounds', most: MAX_ROUNDS });
      break;
    }
    let next: ModuleDecl | undefined;
    for (const v of found) {
      const attempt = rewriteOne(cur, v, found, observe, builtIfs, clones);
      if (attempt.module !== undefined) {
        next = attempt.module;
        break;
      }
      given.add(reasonKey(v));
      unreached.set(reasonKey(v), attempt.reason);
    }
    if (next === undefined) break;
    cur = next;
  }
  if (cur === m) return { module: m, builtIfs, unreached };
  return { module: withoutDeadCopies(cur, clones), builtIfs, unreached };
}

function withoutDeadCopies(m: ModuleDecl, clones: ReadonlySet<string>): ModuleDecl {
  let funcs = m.funcs;
  for (;;) {
    const called = calledNames({ ...m, funcs });
    const keep = funcs.filter((f) => !clones.has(f.name) || called.has(f.name));
    if (keep.length === funcs.length) break;
    funcs = keep;
  }
  return funcs === m.funcs ? m : { ...m, funcs };
}

const isDispatch = (via: Via): boolean =>
  via === 'dispatch' || via === 'held-function' || via === 'held-union';

function unlikeSlots(v: UniformityViolation, observe: UniformityObservation): Set<Expr> {
  const staysInPlace = !v.isProven || isDispatch(v.via);
  const unlike = (at: Uniformity): boolean =>
    at === 'non-uniform' || (at === 'unknown' && staysInPlace);
  return new Set([...observe.slot].flatMap(([slot, at]) => (unlike(at) ? [slot] : [])));
}

function rewriteOne(
  m: ModuleDecl,
  v: UniformityViolation,
  found: readonly UniformityViolation[],
  observe: UniformityObservation,
  builtIfs: Map<Stmt, BuiltIf>,
  clones: Set<string>,
):
  | { module: ModuleDecl; reason?: undefined }
  | { module?: undefined; reason: DerivativeRewriteReason } {
  const plan = planOf(v.call);
  if (plan === undefined) return { reason: { kind: 'other' } };
  const fn = m.funcs.find((f) => f.name === v.fn);
  if (fn === undefined) return { reason: { kind: 'other' } };
  let chain: Level[];
  try {
    chain = chainOf(m, fn, v.call, observe);
  } catch (e) {
    if (e instanceof Refusal) return { reason: e.reason };
    throw e;
  }
  const group: { call: Call; plan: TargetPlan; site: Site }[] = [
    { call: v.call, plan, site: chain[chain.length - 1]!.site },
  ];
  for (const w of found) {
    if (w === v || w.fn !== v.fn) continue;
    const p = planOf(w.call);
    if (p === undefined) continue;
    let other: Level[];
    try {
      other = chainOf(m, fn, w.call, observe);
    } catch (e) {
      if (e instanceof Refusal) continue;
      throw e;
    }
    if (!sameChain(chain, other)) continue;
    group.push({ call: w.call, plan: p, site: other[other.length - 1]!.site });
  }
  const ordered = linearGroup(chain, group);
  for (const attempt of ordered.length > 1 ? [ordered, [group[0]!]] : [[group[0]!]]) {
    try {
      return { module: applyRewrite(m, chain, attempt, builtIfs, clones, unlikeSlots(v, observe)) };
    } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      if (attempt.length === 1) {
        const reason =
          plan.kind === 'whole' && e.reason.kind !== 'loop-variant'
            ? {
                kind: 'no-gradient' as const,
                texture: nameOf(v.call.args[0]) ?? v.callee,
                what: plan.what,
              }
            : e.reason;
        return { reason };
      }
    }
  }
  return { reason: { kind: 'other' } };
}
