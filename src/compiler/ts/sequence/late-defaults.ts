import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { mapChildren } from '../../../core/ir/visit.js';
import { optionalInner } from '../optional.js';
import { unionMembers } from '../union/registry.js';
import type { Child } from './arguments.js';
import { isLateDefault, standsForNoArgument } from './moved.js';
import { pendingIn, writesOfPending } from './pending.js';
import { effectsIn, type Fn } from './writes.js';

interface Late {
  readonly given: Expr;
  readonly fallback: Expr;
  readonly on: (given: Expr) => Expr;
}

type Select = Extract<Expr, { op: 'select' }>;

function lateOfUnion(e: Select, cond: Extract<Expr, { op: 'compare' }>): Late | undefined {
  if (cond.a.op !== 'member' || cond.a.field !== 'tag') return undefined;
  const given = cond.a.base;
  const on = (v: Expr): Expr => {
    const swap = (x: Expr): Expr => (x === given ? v : mapChildren(x, swap));
    return { ...e, cond: swap(cond), ifTrue: swap(e.ifTrue) };
  };
  return { given, fallback: e.ifFalse, on };
}

function lateOf(e: Expr): Late | undefined {
  if (!isLateDefault(e) || standsForNoArgument(e)) return undefined;
  if (e.op === 'call') {
    const [given, fallback] = e.args;
    return { given: given!, fallback: fallback!, on: (v) => ({ ...e, args: [v, fallback!] }) };
  }
  if (e.op !== 'select') return undefined;
  if (e.cond.op === 'compare') return lateOfUnion(e, e.cond);
  if (e.cond.op !== 'member') return undefined;
  const { cond, ifTrue, ifFalse } = e;
  const read = (base: Expr): Expr => (ifTrue.op === 'member' ? { ...ifTrue, base } : ifTrue);
  return {
    given: cond.base,
    fallback: ifFalse,
    on: (base) => ({ ...e, cond: { ...cond, base }, ifTrue: read(base) }),
  };
}

export const defaultOf = (e: Expr): Expr | undefined =>
  standsForNoArgument(e) ? e : lateOf(e)?.fallback;

export const givenPartOf = (e: Expr): Expr | undefined =>
  standsForNoArgument(e) ? undefined : (lateOf(e)?.given ?? e);

const PLAIN: ReadonlySet<ShaderType['kind']> = new Set(['scalar', 'f64', 'vec', 'vec64']);

export function isPlainValue(t: ShaderType): boolean {
  const held = optionalInner(t) ?? t;
  return (unionMembers(held) ?? [held]).every((m) => PLAIN.has(m.kind));
}

export const hasLateDefault = (args: readonly Expr[]): boolean =>
  args.some((expr, i) => {
    const next = args[i + 1];
    if (!standsForNoArgument(expr)) return lateOf(expr) !== undefined;
    return next !== undefined && !standsForNoArgument(next);
  });

const isSettledFirst = (c: Child): boolean =>
  c.heldUntil === undefined || c.place === true || c.givenBack !== undefined;

export const givenOf = (children: readonly Child[]): Child[] =>
  children.flatMap((c) => {
    const expr = givenPartOf(c.expr);
    const { heldUntil: _, ...own } = c;
    return expr === undefined || !isSettledFirst(c) ? [] : [{ ...own, expr }];
  });

export function writtenByDefaults(children: readonly Child[], fn: Fn): ReadonlySet<string> {
  const defaults = children.flatMap(({ expr }) => defaultOf(expr) ?? []);
  return new Set([
    ...defaults.flatMap((d) => [...effectsIn(d, fn)]),
    ...writesOfPending(
      defaults.flatMap((d) => pendingIn(d, fn)),
      fn,
    ),
  ]);
}

export function withDefaults(children: readonly Child[], taken: readonly Expr[]): Child[] {
  const given = taken.values();
  return children.map((child) => {
    const { expr, live, place, keptObject, givenBack, heldUntil } = child;
    if (standsForNoArgument(expr)) return child;
    if (!isSettledFirst(child)) return child;
    const value = given.next().value!;
    const late = lateOf(expr);
    if (late !== undefined) return { expr: late.on(value), place: place === true };
    if (heldUntil !== undefined) return { expr: value, heldUntil };
    const isAPlace = place === true || keptObject === true || givenBack !== undefined;
    return { expr: value, live: live === true, place: isAPlace };
  });
}
