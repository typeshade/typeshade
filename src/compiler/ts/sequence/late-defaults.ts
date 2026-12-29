import type { Expr } from '../../../core/ir/nodes.js';
import { childOf, fatesBy, type Child, type Defaults } from './arguments.js';
import { isLateDefault, standsForNoArgument } from './moved.js';
import { pendingIn, writesOfPending } from './pending.js';
import { writesIn, type Call, type Fn } from './writes.js';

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

export const hasLateDefault = ({ args }: Call): boolean =>
  args.some((e, i) => {
    const next = args[i + 1];
    if (!standsForNoArgument(e)) return lateOf(e) !== undefined;
    return next !== undefined && !standsForNoArgument(next);
  });

interface Default {
  readonly at: number;
  readonly part: Expr;
}

const givenPart = (e: Expr): Expr | undefined =>
  standsForNoArgument(e) ? undefined : (lateOf(e)?.given ?? e);

function defaultPart(e: Expr): Expr | undefined {
  if (standsForNoArgument(e)) return e;
  const late = lateOf(e);
  return late !== undefined && e.op === 'call' ? late.fallback : late && e;
}

const defaultsOf = ({ args }: Call): Default[] =>
  args.flatMap((e, at) => {
    const part = defaultPart(e);
    return part === undefined ? [] : [{ at, part }];
  });

const replaces = ({ part }: Default, object: Expr, fn: Fn): boolean =>
  fatesBy([part], object, fn).some((fate) => fate.endsWith('replaced'));

function laterChild(call: Call, i: number, object: Expr, later: readonly Default[], fn: Fn): Child {
  const touching = later.filter((d) => fatesBy([d.part], object, fn).some((f) => f !== 'kept'));
  const replacing = later.find((d) => replaces(d, object, fn)) ?? touching[0];
  const defaults: Defaults | undefined = replacing && {
    at: touching.map((d) => d.at),
    replacing: replacing.at,
  };
  const parts = later.map((d) => d.part);
  return childOf(call, i, object, parts, fn, defaults);
}

export interface Given {
  readonly at: number;
  readonly child: Child;
  readonly keptBefore: number | undefined;
}

export function givenArguments(call: Call, fn: Fn): Given[] {
  const parts = call.args.map(givenPart);
  const defaults = defaultsOf(call);
  return parts.flatMap((given, at) => {
    if (given === undefined) return [];
    const others = defaults.filter((d) => d.at !== at);
    const next = parts.slice(at + 1).filter((e) => e !== undefined);
    if (fatesBy(next, given, fn).some((fate) => fate.endsWith('replaced'))) {
      const all = [...next, ...others.map((d) => d.part)];
      return [{ at, child: childOf(call, at, given, all, fn), keptBefore: undefined }];
    }
    const first = others.findIndex((d) => replaces(d, given, fn));
    const [seen, rest] = first < 0 ? [others, []] : [others.slice(0, first), others.slice(first)];
    if (rest.length > 0) laterChild(call, at, given, rest, fn);
    const later = [...next, ...seen.map((d) => d.part)];
    return [{ at, child: childOf(call, at, given, later, fn), keptBefore: rest[0]?.at }];
  });
}

export function writtenByDefaults(call: Call, fn: Fn, after = -1): ReadonlySet<string> {
  const parts = defaultsOf(call).flatMap(({ at, part }) =>
    at > after ? [lateOf(part)?.fallback ?? part] : [],
  );
  return new Set([
    ...parts.flatMap((d) => [...writesIn(d, fn)]),
    ...writesOfPending(
      parts.flatMap((d) => pendingIn(d, fn)),
      fn,
    ),
  ]);
}

export function withDefaults(
  call: Call,
  given: readonly Given[],
  taken: readonly Expr[],
  fn: Fn,
  take: (child: Child, after: ReadonlySet<string>) => Expr,
): Expr[] {
  const args = [...call.args];
  given.forEach(({ at }, k) => (args[at] = taken[k]!));
  const defaults = defaultsOf(call);
  defaults.forEach(({ at }, k) => {
    const from = defaults.slice(k);
    for (const g of given) {
      const isDone = g.at < at && lateOf(call.args[g.at]!) !== undefined;
      if (g.keptBefore !== at || g.child.live === true || isDone) continue;
      args[g.at] = take(
        laterChild(call, g.at, args[g.at]!, from, fn),
        writtenByDefaults(call, fn, at - 1),
      );
    }
    const whole = lateOf(call.args[at]!)?.on(args[at]!) ?? args[at]!;
    args[at] = take(
      laterChild(call, at, whole, from.slice(1), fn),
      writtenByDefaults(call, fn, at),
    );
  });
  return args;
}
