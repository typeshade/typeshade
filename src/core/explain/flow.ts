import { exactly, larger, plus, times, type Count, type Place } from './count.js';

export interface Bounds {
  readonly atLeast: number;
  readonly atMost: Count;
}

export interface Flow {
  readonly next?: Bounds | undefined;
  readonly break?: Bounds | undefined;
  readonly continue?: Bounds | undefined;
  readonly return?: Bounds | undefined;
  readonly discard?: Bounds | undefined;
}

const WAYS = ['next', 'break', 'continue', 'return', 'discard'] as const;

export const NOTHING: Bounds = { atLeast: 0, atMost: exactly(0) };
export const ONE: Bounds = { atLeast: 1, atMost: exactly(1) };

export const isQuiet = (f: Flow): boolean =>
  f.discard === undefined && (f.next === undefined || f.next.atMost.value === 0);

const inRange = (n: number): number => Math.min(n, Number.MAX_SAFE_INTEGER);

export class Flows {
  constructor(private readonly at: Place) {}

  private add(a: Bounds, b: Bounds): Bounds {
    return {
      atLeast: inRange(a.atLeast + b.atLeast),
      atMost: plus(a.atMost, b.atMost, this.at),
    };
  }

  oneOf(a: Bounds | undefined, b: Bounds | undefined): Bounds | undefined {
    if (a === undefined || b === undefined) return a ?? b;
    return {
      atLeast: Math.min(a.atLeast, b.atLeast),
      atMost: larger(a.atMost, b.atMost, this.at),
    };
  }

  private each(way: (w: (typeof WAYS)[number]) => Bounds | undefined): Flow {
    return Object.fromEntries(WAYS.map((w) => [w, way(w)]));
  }

  either(a: Flow, b: Flow): Flow {
    return this.each((w) => this.oneOf(a[w], b[w]));
  }

  then(a: Flow, b: Flow): Flow {
    const { next } = a;
    if (next === undefined) return a;
    return this.each((w) => {
      const after = b[w] === undefined ? undefined : this.add(next, b[w]);
      return w === 'next' ? after : this.oneOf(a[w], after);
    });
  }

  inAnyOrder(flows: readonly Flow[]): Flow {
    const none = exactly(0);
    const sum = (counts: readonly Count[]): Count =>
      counts.reduce((x, y) => plus(x, y, this.at), none);
    const next = flows.map((f) => f.next ?? NOTHING).reduce((x, y) => this.add(x, y), NOTHING);
    const discards = flows.flatMap((f) => (f.discard === undefined ? [] : [f.discard]));
    if (discards.length === 0) return { next };
    const most = flows.map((f) => this.oneOf(f.next, f.discard)?.atMost ?? none);
    return {
      next,
      discard: { atLeast: Math.min(...discards.map((d) => d.atLeast)), atMost: sum(most) },
    };
  }

  copies(f: Flow, n: number): Flow {
    return this.inAnyOrder(Array.from({ length: n }, () => f));
  }

  loop(cond: Flow, body: Flow, update: Flow, turns: Bounds): Flow {
    const turn = this.then(cond, body);
    const complete = this.then({ next: this.oneOf(turn.next, turn.continue) }, update);
    const before = (all: Count): Bounds => ({
      atLeast: 0,
      atMost: times(all, complete.next?.atMost ?? exactly(0), this.at),
    });
    const { value } = turns.atMost;
    const beforeTheLast = before(value === null ? turns.atMost : exactly(Math.max(0, value - 1)));
    const leaves = (b: Bounds | undefined): Bounds | undefined =>
      b === undefined ? undefined : this.add(beforeTheLast, b);
    const allTurns: Bounds = {
      atLeast: inRange(turns.atLeast * (complete.next?.atLeast ?? 0)),
      atMost: before(turns.atMost).atMost,
    };
    const canEnd = complete.next !== undefined || turns.atLeast === 0;
    const end = canEnd ? this.then({ next: allTurns }, cond) : {};
    return {
      next: this.oneOf(end.next, leaves(turn.break)),
      return: leaves(turn.return),
      discard: this.oneOf(end.discard, leaves(this.oneOf(turn.discard, complete.discard))),
    };
  }
}
