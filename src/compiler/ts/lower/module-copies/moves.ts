import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { NEW_OBJECT, placeKey, stepsInside, stepsMeet, within, type Place } from './place.js';

export interface Move {
  readonly from: Place;
  readonly to: Place;
}

const keyOf = ({ from, to }: Move): string => `${placeKey(from)}>${placeKey(to)}`;

export class Moves {
  private readonly made = new Map<string, Map<string, Move>>();

  constructor(funcs: readonly FuncDecl[]) {
    for (const f of funcs) this.made.set(f.name, new Map());
  }

  of(fn: string): readonly Move[] {
    return [...(this.made.get(fn)?.values() ?? [])];
  }

  note(fn: string, moves: readonly Move[]): boolean {
    const known = this.made.get(fn)!;
    const before = known.size;
    for (const move of moves) known.set(keyOf(move), move);
    return known.size > before;
  }
}

export const movesInto = (targets: readonly Place[], objects: readonly Place[]): Move[] =>
  objects
    .filter((o) => o.root !== NEW_OBJECT)
    .flatMap((from) => targets.map((to) => ({ from, to })))
    .filter(({ from, to }) => placeKey(from) !== placeKey(to));

const isUnder = (object: Place, holder: Place): boolean =>
  holder.root === object.root &&
  holder.steps.length <= object.steps.length &&
  stepsMeet(holder.steps, object.steps);

export const isGone = (object: Place, gone: readonly Place[]): boolean =>
  gone.some(
    (whole) =>
      isUnder(object, whole) &&
      whole.steps.every((s, i) => s !== undefined && s === object.steps[i]),
  );

export const addMoves = (known: readonly Move[], more: readonly Move[]): readonly Move[] => [
  ...new Map([...known, ...more].map((move) => [keyOf(move), move])).values(),
];

const onward = (at: Place, moves: readonly Move[]): Place[] =>
  moves
    .filter(({ from }) => isUnder(at, from))
    .map(({ from, to }) => within(to, at.steps.slice(from.steps.length)));

export const movesAfter = (moved: readonly Move[], moves: readonly Move[]): Move[] => [
  ...moves,
  ...moved.flatMap(({ from, to }) => onward(to, moves).map((next) => ({ from, to: next }))),
];

export function movedOnward(
  object: Place,
  moved: readonly Move[],
  moves: readonly Move[],
  hasLeft: boolean,
): Move[] {
  const at = moved.filter(({ from }) => placeKey(from) === placeKey(object)).map(({ to }) => to);
  return [...(hasLeft ? [] : [object]), ...at]
    .flatMap((place) => onward(place, moves))
    .map((to) => ({ from: object, to }));
}

export const writesIntoMoved = (moved: readonly Move[], write: Place): Place[] =>
  moved.flatMap(({ from, to }) => {
    const inside = stepsInside(to, write);
    return inside === undefined ? [] : [within(from, inside)];
  });
