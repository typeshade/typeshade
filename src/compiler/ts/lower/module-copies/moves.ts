import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { NEW_OBJECT, placeKey, stepsInside, stepsMeet, within, type Place } from './place.js';

export interface Move {
  readonly from: Place;
  readonly to: Place;
}

const MOST_MOVES = 64;

const keyOf = ({ from, to }: Move): string => `${placeKey(from)}>${placeKey(to)}`;

const mayBeAnother = ({ from, to }: Move): boolean =>
  placeKey(from) !== placeKey(to) || from.steps.includes(undefined);

const isUnder = (object: Place, holder: Place): boolean =>
  holder.root === object.root &&
  holder.steps.length <= object.steps.length &&
  stepsMeet(holder.steps, object.steps);

export const placesMeet = (a: Place, b: Place): boolean =>
  a.root === b.root && stepsMeet(a.steps, b.steps);

export const isGone = (object: Place, gone: readonly Place[]): boolean =>
  gone.some(
    (whole) =>
      isUnder(object, whole) &&
      whole.steps.every((s, i) => s !== undefined && s === object.steps[i]),
  );

export const placesAfter = (object: Place, moves: readonly Move[]): Place[] =>
  moves
    .filter(({ from }) => isUnder(object, from))
    .map(({ from, to }) => within(to, object.steps.slice(from.steps.length)));

const atAnyIndex = (place: Place): Place => ({
  root: place.root,
  steps: place.steps.map((s) => (typeof s === 'number' ? undefined : s)),
});

export const addMoves = (known: readonly Move[], more: readonly Move[]): readonly Move[] => [
  ...new Map([...known, ...more].map((move) => [keyOf(move), move])).values(),
];

export function inAnyOrder(moves: readonly Move[]): readonly Move[] {
  let all = addMoves([], moves);
  for (let before = -1; before !== all.length;) {
    if (all.length > MOST_MOVES)
      all = addMoves(
        [],
        all.map(({ from, to }) => ({ from: atAnyIndex(from), to: atAnyIndex(to) })),
      );
    before = all.length;
    const known = all;
    all = addMoves(
      known,
      known.flatMap(({ from, to }) => placesAfter(to, known).map((next) => ({ from, to: next }))),
    );
  }
  return all;
}

export class Moves {
  private readonly made = new Map<string, readonly Move[]>();

  constructor(funcs: readonly FuncDecl[]) {
    for (const f of funcs) this.made.set(f.name, []);
  }

  of(fn: string): readonly Move[] {
    return this.made.get(fn) ?? [];
  }

  note(fn: string, moves: readonly Move[], isRepeated: boolean): boolean {
    if (moves.length === 0) return false;
    const known = this.of(fn);
    const all = isRepeated ? inAnyOrder([...known, ...moves]) : addMoves(known, moves);
    const keys = new Set(known.map(keyOf));
    if (all.length === known.length && all.every((move) => keys.has(keyOf(move)))) return false;
    this.made.set(fn, all);
    return true;
  }
}

export const movesInto = (targets: readonly Place[], objects: readonly Place[]): Move[] =>
  objects
    .filter((o) => o.root !== NEW_OBJECT)
    .flatMap((from) => targets.map((to) => ({ from, to })))
    .filter(mayBeAnother);

export function movedOnward(
  object: Place,
  moved: readonly Move[],
  moves: readonly Move[],
  hasLeft: boolean,
): Move[] {
  const at = moved.filter(({ from }) => placeKey(from) === placeKey(object)).map(({ to }) => to);
  return [...(hasLeft ? [] : [object]), ...at]
    .flatMap((place) => placesAfter(place, moves))
    .map((to) => ({ from: object, to }));
}

export const writesIntoMoved = (moved: readonly Move[], write: Place): Place[] =>
  moved.flatMap(({ from, to }) => {
    const inside = stepsInside(to, write);
    return inside === undefined ? [] : [within(from, inside)];
  });
