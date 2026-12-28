import type { Expr } from '../../ir/nodes.js';
import { classify } from './classify.js';
import { joinKnown, widestChoice } from './lattice.js';
import type { Choice, Chosen, Cx, Env, Known, Via } from './types.js';

export const UNKNOWN_CHOICE: Chosen = {
  at: 'unknown',
  why: 'a choice this compiler cannot classify',
};

export const chosenUnder = (value: Known, around: Known): Chosen | undefined =>
  value.choice && widestChoice(value.choice, around, value.choice.tag);

const isProven = (value: Known): boolean =>
  value.choice !== undefined &&
  (value.choice.at === 'non-uniform' ||
    (value.choice.tag === 'varies' && value.at === 'non-uniform'));

export function joinArgument(a: Known, b: Known): Known {
  const { choice, ...whole } = joinKnown(a, b);
  if (a.choice === undefined || b.choice === undefined)
    return choice ? { ...whole, choice } : whole;
  const tag = a.choice.tag === b.choice.tag ? a.choice.tag : undefined;
  const joined = widestChoice(a.choice, b.choice, isProven(a) || isProven(b) ? 'varies' : tag);
  return { ...whole, choice: a.choice.at === b.choice.at ? joined : { ...joined, at: 'unknown' } };
}

function choiceOfTag(cx: Cx, env: Env, tag: Expr): Chosen {
  if (tag.op === 'lit') return { at: 'uniform', why: 'a constant', tag: Number(tag.value) };
  if (tag.op === 'member' && cx.source.choosesBy?.(tag.base.type) !== undefined)
    return classify(cx, env, tag.base).choice ?? UNKNOWN_CHOICE;
  const { at, why } = classify(cx, env, tag);
  return { at, why, tag: 'varies' };
}

function pickedOf(cx: Cx, env: Env, by: Expr, arms: readonly Expr[]): Chosen {
  const start: Chosen = classify(cx, env, by);
  const parts = arms.map((arm) => classify(cx, env, arm).choice ?? UNKNOWN_CHOICE);
  const { at, why } = parts.reduce((a, b) => widestChoice(a, b, 'varies'), start);
  return { at, why, tag: 'varies' };
}

const holdsOnlyItsTag = (cx: Cx, e: Expr): boolean =>
  e.type.kind === 'struct' &&
  cx.m.structs.find((s) => s.name === (e.type as { name: string }).name)?.fields.length === 1;

const isModuleVariable = (cx: Cx, name: string): boolean =>
  (cx.m.vars ?? []).some((v) => v.name === name);

export function choiceOf(cx: Cx, env: Env, e: Expr, whole: Known): Chosen {
  switch (e.op) {
    case 'construct':
      return e.args[0] === undefined ? UNKNOWN_CHOICE : choiceOfTag(cx, env, e.args[0]);
    case 'select':
      return pickedOf(cx, env, e.cond, [e.ifTrue, e.ifFalse]);
    case 'matchExpr':
      return pickedOf(cx, env, e.scrutinee, [...e.cases.map(([, arm]) => arm), e.default]);
    case 'index': {
      const { at, why } = classify(cx, env, e.idx);
      return at === 'non-uniform' ? { at, why } : UNKNOWN_CHOICE;
    }
    case 'call':
      return holdsOnlyItsTag(cx, e) ? { at: whole.at, why: whole.why } : UNKNOWN_CHOICE;
    case 'varref':
      if (isModuleVariable(cx, e.name)) return { at: whole.at, why: whole.why };
      return whole.choice ?? UNKNOWN_CHOICE;
    case 'param':
      return whole.choice ?? UNKNOWN_CHOICE;
    default:
      return UNKNOWN_CHOICE;
  }
}

export interface Dispatch {
  readonly cause: Known;
  readonly via: Via;
  readonly isProven: boolean;
}

const HOLDS: Readonly<Record<Choice, Via>> = { function: 'held-function', union: 'held-union' };

export function dispatchOn(cx: Cx, env: Env, tag: Expr): Dispatch | undefined {
  const by = tag.op === 'member' ? cx.source.choosesBy?.(tag.base.type) : undefined;
  const value = classify(cx, env, by !== undefined && tag.op === 'member' ? tag.base : tag);
  if (value.at !== 'non-uniform') return undefined;
  const { at, why, choice } = value;
  if (by === undefined || choice === undefined)
    return { cause: { at, why }, via: 'dispatch', isProven: true };
  if (choice.at === 'non-uniform')
    return { cause: { at, why: choice.why }, via: 'dispatch', isProven: true };
  return { cause: { at, why }, via: HOLDS[by], isProven: isProven(value) };
}
