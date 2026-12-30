import {
  larger,
  notKnown,
  plus,
  times,
  exactly,
  type Count,
  type Place,
  type Unknown,
} from './count.js';
import type { Arithmetic } from './flow.js';
import {
  bothOf,
  countedAsOneTurn,
  eitherOf,
  inTurns,
  NO_OPERATIONS,
  type Operations,
} from './operations.js';

export interface Measure<V> extends Arithmetic<V> {
  readonly inTurns: (v: V, turns: number, at: Place) => V;
  readonly inUnknownTurns: (v: V, why: Unknown) => V;
  readonly countsUnknownTurnsAsOne: boolean;
}

export type Runs = ReadonlyMap<string, Count>;

export interface Sheet {
  readonly total: Operations;
  readonly parts: ReadonlyMap<string, Operations>;
}

type Table<T> = ReadonlyMap<string, T>;

function together<T>(a: Table<T>, b: Table<T>, both: (x: T, y: T) => T): Table<T> {
  if (a.size === 0 || a === b) return b;
  if (b.size === 0) return a;
  const out = new Map(a);
  for (const [key, y] of b) {
    const x = out.get(key);
    out.set(key, x === undefined ? y : both(x, y));
  }
  return out;
}

const added = <T>(a: Table<T>, b: Table<T>, both: (x: T, y: T) => T): Table<T> =>
  together(a, a === b ? new Map(b) : b, both);

const eachOf = <T>(table: Table<T>, to: (v: T) => T): Table<T> =>
  table.size === 0 ? table : new Map([...table].map(([key, v]) => [key, to(v)]));

export const runsMeasure = (at: Place): Measure<Runs> => ({
  nothing: new Map(),
  plus: (a, b) => added(a, b, (x, y) => plus(x, y, at)),
  oneOf: (a, b) => together(a, b, (x, y) => larger(x, y, at)),
  inTurns: (v, turns, loop) => eachOf(v, (c) => times(exactly(turns), c, loop)),
  inUnknownTurns: (v, why) => eachOf(v, (c) => times(notKnown(why), c, why)),
  countsUnknownTurnsAsOne: false,
});

export const operationsMeasure = (at: Place): Measure<Operations> => ({
  nothing: NO_OPERATIONS,
  plus: (a, b) => (a === NO_OPERATIONS ? b : b === NO_OPERATIONS ? a : bothOf(a, b, at)),
  oneOf: (a, b) =>
    a === b || b === NO_OPERATIONS ? a : a === NO_OPERATIONS ? b : eitherOf(a, b, at),
  inTurns: (v, turns) => (v === NO_OPERATIONS ? v : inTurns(v, turns, at)),
  inUnknownTurns: countedAsOneTurn,
  countsUnknownTurnsAsOne: true,
});

const NO_SHEET: Sheet = { total: NO_OPERATIONS, parts: new Map() };

export function sheetMeasure(at: Place): Measure<Sheet> {
  const one = operationsMeasure(at);
  const all = (v: Sheet, to: (o: Operations) => Operations): Sheet =>
    v === NO_SHEET ? v : { total: to(v.total), parts: eachOf(v.parts, to) };
  return {
    nothing: NO_SHEET,
    plus: (a, b) =>
      a === NO_SHEET
        ? b
        : b === NO_SHEET
          ? a
          : { total: one.plus(a.total, b.total), parts: added(a.parts, b.parts, one.plus) },
    oneOf: (a, b) =>
      a === b || b === NO_SHEET
        ? a
        : a === NO_SHEET
          ? b
          : { total: one.oneOf(a.total, b.total), parts: together(a.parts, b.parts, one.oneOf) },
    inTurns: (v, turns, loop) => all(v, (o) => one.inTurns(o, turns, loop)),
    inUnknownTurns: (v, why) => all(v, (o) => one.inUnknownTurns(o, why)),
    countsUnknownTurnsAsOne: true,
  };
}
