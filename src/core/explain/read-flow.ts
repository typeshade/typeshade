import { exactly, larger, plus, times, type Count, type Place } from './count.js';
import { Flows, type Flow } from './flow.js';

export interface Bounds {
  readonly atLeast: number;
  readonly atMost: Count;
}

export type ReadFlow = Flow<Bounds>;

export const NOTHING: Bounds = { atLeast: 0, atMost: exactly(0) };
export const ONE: Bounds = { atLeast: 1, atMost: exactly(1) };

export const isQuiet = (f: ReadFlow): boolean =>
  f.discard === undefined && (f.next === undefined || f.next.atMost.value === 0);

const inRange = (n: number): number => Math.min(n, Number.MAX_SAFE_INTEGER);

export class ReadFlows extends Flows<Bounds> {
  constructor(private readonly at: Place) {
    super({
      nothing: NOTHING,
      plus: (a, b) => ({
        atLeast: inRange(a.atLeast + b.atLeast),
        atMost: plus(a.atMost, b.atMost, at),
      }),
      oneOf: (a, b) => ({
        atLeast: Math.min(a.atLeast, b.atLeast),
        atMost: larger(a.atMost, b.atMost, at),
      }),
    });
  }

  inAnyOrder(flows: readonly ReadFlow[]): ReadFlow {
    const none = exactly(0);
    const sum = (counts: readonly Count[]): Count =>
      counts.reduce((x, y) => plus(x, y, this.at), none);
    const next = flows
      .map((f) => f.next ?? NOTHING)
      .reduce((x, y) => this.numbers.plus(x, y), NOTHING);
    const discards = flows.flatMap((f) => (f.discard === undefined ? [] : [f.discard]));
    if (discards.length === 0) return { next };
    const most = flows.map((f) => this.oneOf(f.next, f.discard)?.atMost ?? none);
    return {
      next,
      discard: { atLeast: Math.min(...discards.map((d) => d.atLeast)), atMost: sum(most) },
    };
  }

  copies(f: ReadFlow, n: number): ReadFlow {
    return this.inAnyOrder(Array.from({ length: n }, () => f));
  }

  loop(cond: ReadFlow, body: ReadFlow, update: ReadFlow, turns: Bounds): ReadFlow {
    const { value } = turns.atMost;
    const beforeLast = value === null ? turns.atMost : exactly(Math.max(0, value - 1));
    return this.repeat(this.oneTurn(cond, body, update), cond, {
      allTurns: (turn) => ({
        atLeast: inRange(turns.atLeast * turn.atLeast),
        atMost: times(turns.atMost, turn.atMost, this.at),
      }),
      beforeTheLast: (turn) => ({ atLeast: 0, atMost: times(beforeLast, turn.atMost, this.at) }),
      canBeNone: turns.atLeast === 0,
    });
  }
}
