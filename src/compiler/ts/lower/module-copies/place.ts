import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { isOptional } from '../../optional.js';

export type Step = string | number | undefined;

export interface Place {
  readonly root: string | number;
  readonly steps: readonly Step[];
}

export const NEW_OBJECT = '';

const MOST_STEPS = 5;

export const isObject = (t: ShaderType): boolean => t.kind === 'struct' || t.kind === 'array';

export const within = (place: Place, steps: readonly Step[]): Place =>
  place.root === NEW_OBJECT
    ? place
    : { root: place.root, steps: [...place.steps, ...steps].slice(0, MOST_STEPS) };

export const placeKey = ({ root, steps }: Place): string => JSON.stringify([root, ...steps]);

export function addPlaces(to: Map<string, Place>, from: Iterable<Place>): boolean {
  const before = to.size;
  for (const place of from) to.set(placeKey(place), place);
  return to.size > before;
}

export function stepsMeet(a: readonly Step[], b: readonly Step[]): boolean {
  const shared = Math.min(a.length, b.length);
  for (let i = 0; i < shared; i++) {
    if (a[i] !== undefined && b[i] !== undefined && a[i] !== b[i]) return false;
  }
  return true;
}

export function stepsInside(object: Place, write: Place): readonly Step[] | undefined {
  return object.root === write.root &&
    write.steps.length > object.steps.length &&
    stepsMeet(object.steps, write.steps)
    ? write.steps.slice(object.steps.length)
    : undefined;
}

export const replaces = (whole: Place, write: Place): boolean =>
  whole.root === write.root &&
  whole.steps.length < write.steps.length &&
  whole.steps.every((step, i) => step !== undefined && step === write.steps[i]);

export const isPresenceTest = (e: Expr): boolean =>
  e.op === 'member' && e.field !== 'value' && isOptional(e.base.type);

export interface Chain {
  readonly root: Expr;
  readonly steps: readonly Step[];
  readonly indexes: readonly Expr[];
}

export function chainOf(e: Expr): Chain {
  const steps: Step[] = [];
  const indexes: Expr[] = [];
  let at = e;
  while (at.op === 'member' || at.op === 'index') {
    if (at.op === 'member') {
      if (!isOptional(at.base.type)) steps.unshift(at.field);
    } else {
      steps.unshift(
        at.idx.op === 'lit' && typeof at.idx.value === 'number' ? at.idx.value : undefined,
      );
      indexes.unshift(at.idx);
    }
    at = at.base;
  }
  return { root: at, steps, indexes };
}
