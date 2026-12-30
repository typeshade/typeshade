import type { Expr } from '../../../core/ir/nodes.js';
import { boolT } from '../../../core/ir/types.js';
import { isCopy } from '../copied-value.js';
import { optionalInner } from '../optional.js';
import {
  argumentAt,
  isOfTheCaller,
  mayGiveBack,
  refuseUnsure,
  partBefore,
  settledForm,
  type Child,
} from './arguments.js';
import { objectsGivenBy } from './given-back.js';
import { isReadAtCall, standsForNoArgument } from './moved.js';
import { defaultOf, givenPartOf, hasLateDefault } from './late-defaults.js';
import { isReference, readsAnOldObject } from './old-reads.js';
import { pendingIn, waitingStatements, writesOfPending } from './pending.js';
import { choosesTheSame } from './steady-choice.js';
import { effectsIn, hasEffect, isPlace, placeArg, readsAny, type Call, type Fn } from './writes.js';

const allWritesOf = (run: readonly Expr[], fn: Fn): ReadonlySet<string> =>
  new Set([
    ...run.flatMap((e) => [...effectsIn(e, fn)]),
    ...writesOfPending(
      run.flatMap((e) => pendingIn(e, fn)),
      fn,
    ),
  ]);

const isCertain = (d: Expr): boolean => standsForNoArgument(d);

const lit = (value: boolean): Expr => ({ op: 'lit', type: boolT, value });

const mayRun = (d: Expr): Expr =>
  isCertain(d)
    ? d
    : { op: 'select', type: d.type, cond: lit(true), ifTrue: lit(false), ifFalse: d };

const objectOf = (e: Expr): Expr =>
  e.op === 'construct' && optionalInner(e.type) !== undefined ? objectOf(e.args[0]!) : e;

function mayBeACopy(e: Expr): boolean {
  if (isCopy(e)) return true;
  if (e.op === 'select') return mayBeACopy(e.ifTrue) || mayBeACopy(e.ifFalse);
  return e.op === 'construct' && e.args.some(mayBeACopy);
}

interface Run {
  readonly given: readonly Expr[];
  readonly defaults: readonly Expr[];
}

function heldArgument(call: Call, i: number, { given, defaults }: Run, fn: Fn): Child | undefined {
  const expr = call.args[i]!;
  if (!isReference(expr.type) || isReadAtCall(expr) || !fn.byName.has(call.fn)) return undefined;
  if (mayBeACopy(expr)) return undefined;
  const isWritten = placeArg(call, i, fn);
  const isOnePlace = isPlace(objectOf(expr));
  if (isWritten && !isOnePlace) return undefined;
  if (isOnePlace && readsAnOldObject(objectOf(expr), fn)) return undefined;
  const form = isOnePlace ? { expr, place: true } : settledForm(expr, [...given, ...defaults], fn);
  if (form === undefined) {
    const isQuiet = !hasEffect(expr, fn) && pendingIn(expr, fn).length === 0;
    const isLeftAlone = isQuiet && !readsAny(expr, allWritesOf(given, fn), fn);
    if (!isLeftAlone || !choosesTheSame(expr, allWritesOf(defaults, fn), fn)) return undefined;
  }
  const places = isOnePlace ? [objectOf(expr)] : objectsGivenBy(expr, fn);
  const waiting = waitingStatements(fn);
  const fatesIn = (run: readonly Expr[]): string[] =>
    places.map((place) => fn.objects.fateOf(place, run, fn.self, waiting));
  if (!isOnePlace && fatesIn([expr]).some((fate) => fate.endsWith('replaced'))) return undefined;
  if (fatesIn(given).some((fate) => fate.endsWith('replaced'))) return undefined;
  const all = fatesIn(defaults);
  if (all.every((fate) => fate === 'kept')) return undefined;
  const at = defaults.findIndex((d) => fatesIn([d]).some((fate) => fate.endsWith('replaced')));
  if (at < 0) return form ?? { expr, heldUntil: 'the call' };
  const after = fatesIn(defaults.slice(at));
  if (after.some((fate) => fate.startsWith('changed'))) return undefined;
  const until = defaults[at]!;
  const others = isCertain(until) ? [] : fatesIn(defaults.slice(at + 1));
  const isLiveLater = others.some((fate) => fate.startsWith('changed'));
  if (isLiveLater) {
    const isOver = others.some((fate) => fate.endsWith('replaced'));
    const isAChoice = call.args.some((a) => a.op === 'select' && defaultOf(a) === until);
    if (isOver || !isAChoice) return undefined;
  }
  const isApart = !mayGiveBack(call, i, fn) && !isOfTheCaller(expr, fn);
  if (
    isWritten &&
    !(isCertain(until) && isApart && after.every((fate) => fate === 'surely replaced'))
  )
    return undefined;
  return { ...(form ?? { expr }), heldUntil: until, ...(isLiveLater && { isLiveUnless: until }) };
}

export function argumentsOf(call: Call, fn: Fn): Child[] {
  const { args } = call;
  if (!hasLateDefault(args)) return args.map((_, i) => argumentAt(call, i, args.slice(i + 1), fn));
  const defaultsIn = (some: readonly Expr[]): Expr[] => some.flatMap((e) => defaultOf(e) ?? []);
  const defaults = defaultsIn(args);
  return args.map((expr, i) => {
    const own = defaultOf(expr);
    const lastDefaults = defaultsIn(args.slice(i + 1));
    const given = args.slice(i + 1).flatMap((e) => givenPartOf(e) ?? []);
    const part = givenPartOf(expr);
    if (part === undefined) return argumentAt(call, i, lastDefaults.map(mayRun), fn);
    if (own !== undefined) {
      if (!isReference(expr.type)) return { expr };
      const others = defaults.filter((d) => d !== own);
      const parts = [
        partBefore(call, part, [...given, ...others.map(mayRun)], fn),
        partBefore(call, own, lastDefaults.map(mayRun), fn),
      ];
      if (parts.some((p) => p.givenBack !== undefined)) refuseUnsure(call, fn);
      return { expr, place: parts.every((p) => p.place === true) };
    }
    const held = heldArgument(call, i, { given, defaults }, fn);
    return held ?? argumentAt(call, i, [...given, ...defaults.map(mayRun)], fn);
  });
}

export function inRunOrder(children: readonly Child[]): readonly number[] {
  const isLate = (c: Child): boolean => defaultOf(c.expr) !== undefined;
  const all = children.map((_, i) => i);
  const heldFor = (until: Child['heldUntil']): number[] =>
    all.filter((i) => until !== undefined && children[i]!.heldUntil === until);
  return [
    ...all.filter((i) => !isLate(children[i]!) && children[i]!.heldUntil === undefined),
    ...all
      .filter((i) => isLate(children[i]!))
      .flatMap((i) => [...heldFor(defaultOf(children[i]!.expr)), i]),
    ...heldFor('the call'),
  ];
}
