import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { optionalInner } from '../optional.js';
import type { Child } from './arguments.js';
import { isLateDefault, standsForNoArgument } from './moved.js';
import { pendingIn, writesOfPending } from './pending.js';
import { writesIn, type Fn } from './writes.js';

interface Late {
  readonly given: Expr;
  readonly fallback: Expr;
  readonly on: (given: Expr) => Expr;
}

function lateOf(e: Expr): Late | undefined {
  if (!isLateDefault(e) || standsForNoArgument(e)) return undefined;
  if (e.op === 'call') {
    const [given, fallback] = e.args;
    return { given: given!, fallback: fallback!, on: (v) => ({ ...e, args: [v, fallback!] }) };
  }
  if (e.op !== 'select' || e.cond.op !== 'member') return undefined;
  const { cond, ifTrue, ifFalse } = e;
  const read = (base: Expr): Expr => (ifTrue.op === 'member' ? { ...ifTrue, base } : ifTrue);
  return {
    given: cond.base,
    fallback: ifFalse,
    on: (base) => ({ ...e, cond: { ...cond, base }, ifTrue: read(base) }),
  };
}

const PLAIN: ReadonlySet<ShaderType['kind']> = new Set(['scalar', 'f64', 'vec', 'vec64']);

const isPlainValue = (t: ShaderType): boolean => PLAIN.has((optionalInner(t) ?? t).kind);

export const hasLateDefault = (children: readonly Child[]): boolean =>
  children.every(({ expr }) => isPlainValue(expr.type)) &&
  children.some(({ expr }, i) => {
    const next = children[i + 1]?.expr;
    if (!standsForNoArgument(expr)) return lateOf(expr) !== undefined;
    return next !== undefined && !standsForNoArgument(next);
  });

export const givenOf = (children: readonly Child[]): Child[] =>
  children.flatMap((c) =>
    standsForNoArgument(c.expr) ? [] : [{ ...c, expr: lateOf(c.expr)?.given ?? c.expr }],
  );

export function writtenByDefaults(children: readonly Child[], fn: Fn): ReadonlySet<string> {
  const defaults = children.flatMap(({ expr }) =>
    standsForNoArgument(expr) ? [expr] : (lateOf(expr)?.fallback ?? []),
  );
  return new Set([
    ...defaults.flatMap((d) => [...writesIn(d, fn)]),
    ...writesOfPending(
      defaults.flatMap((d) => pendingIn(d, fn)),
      fn,
    ),
  ]);
}

export function withDefaults(children: readonly Child[], taken: readonly Expr[]): Child[] {
  const given = taken.values();
  return children.map((child) => {
    const { expr, live, place, keptObject, givenBack } = child;
    if (standsForNoArgument(expr)) return child;
    const value = given.next().value!;
    const late = lateOf(expr);
    if (late !== undefined) return { expr: late.on(value), place: place === true };
    const isPlace = place === true || keptObject === true || givenBack !== undefined;
    return { expr: value, live: live === true, place: isPlace };
  });
}
